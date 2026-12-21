/**
 * Accuracy eval: runs every case in evals/cases.json through the real agent against a
 * freshly seeded in-memory database, scores the drafts, and writes evals/results/.
 *
 *   npm run eval                       # all cases
 *   npm run eval -- --case brief-2     # one case
 *   npm run eval -- --tag injection    # one tag
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { runAgent } from '../agent/agent.js';
import { openAiFromEnv } from '../agent/openai-env.js';
import { createMemoryDb } from '../db/memory-db.js';
import { draftRecords, inboundMessages } from '../db/schema/index.js';
import { seedDatabase } from '../db/seed/seed-database.js';
import { pct, scoreCase, summarize, type CaseScore, type EvalCase } from './score.js';

const ROOT = resolve(import.meta.dirname, '../../../..');
const TODAY = '2026-12-20';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const all: EvalCase[] = JSON.parse(await readFile(resolve(ROOT, 'evals/cases.json'), 'utf8'));
  const only = arg('case');
  const tag = arg('tag');
  const cases = all.filter((c) => (!only || c.id === only) && (!tag || c.tags.includes(tag)));
  const requested = Number(arg('concurrency') ?? 4);
  const concurrency = Number.isInteger(requested) && requested > 0 ? requested : 4;
  if (cases.length === 0) throw new Error('No eval cases match.');

  const { llm, stt, vision } = openAiFromEnv();
  /** Media cases go through the same speech-to-text and vision calls as production. */
  const mediaText = async (c: EvalCase): Promise<string | null> => {
    if (!c.file) return c.extractedText ?? null;
    const data = await readFile(resolve(ROOT, c.file));
    const ext = c.file.split('.').pop()?.toLowerCase();
    if (c.channel === 'VOICE') return stt.transcribe(data, c.file.split('/').pop() ?? 'voice.mp3', ext === 'ogg' ? 'audio/ogg' : 'audio/mpeg');
    return vision.readImage(`data:image/${ext === 'png' ? 'png' : 'jpeg'};base64,${data.toString('base64')}`);
  };
  const memory = await createMemoryDb();
  await seedDatabase(memory.db, { password: 'eval-password' });
  console.log(`Running ${cases.length} cases with ${llm.model} (concurrency ${concurrency})...\n`);

  const results: (CaseScore & { transcript?: string | null; drafts: unknown[]; ms: number; tokens: number; outcome: string; note: string | null })[] = [];
  const queue = [...cases];
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const receivedAt = new Date(c.receivedAt ?? `${TODAY}T09:00:00+05:00`);
        const extractedText = await mediaText(c);
        // The tools read the sender's earlier message from the database, as they do in production.
        const [parent] = c.thread
          ? await memory.db.insert(inboundMessages).values({ channel: c.channel, sender: c.sender, rawText: c.thread.originalText, receivedAt }).returning({ id: inboundMessages.id })
          : [];
        const [row] = await memory.db
          .insert(inboundMessages)
          .values({ channel: c.channel, sender: c.sender, senderName: c.senderName ?? null, rawText: c.text, extractedText, receivedAt, parentId: parent?.id ?? null })
          .returning({ id: inboundMessages.id });
        const run = await runAgent({ db: memory.db, llm, today: TODAY }, {
          id: row.id, channel: c.channel, sender: c.sender, senderName: c.senderName ?? null,
          text: c.text, extractedText, receivedAt, thread: c.thread ?? null,
        });
        const drafts = await memory.db.select().from(draftRecords).where(eq(draftRecords.messageId, row.id));
        const score = scoreCase(c, drafts.map((d) => ({
          department: d.department, status: d.status, fields: d.fields, flags: d.flags, followUpQuestion: d.followUpQuestion,
        })), run.flags);
        results.push({ ...score, ...(c.file && { transcript: extractedText }), drafts: drafts.map((d) => ({ department: d.department, status: d.status, followUp: d.followUpQuestion, fields: d.fields })), ms: run.usage.ms, tokens: run.usage.inputTokens + run.usage.outputTokens, outcome: run.outcome, note: run.note });
        const failed = score.checks.filter((check) => !check.pass);
        console.log(`${score.pass ? 'PASS' : 'FAIL'}  ${c.id.padEnd(26)} ${run.outcome.padEnd(9)} ${(run.usage.ms / 1000).toFixed(1)}s` +
          (failed.length ? `\n      ${failed.map((f) => `${f.name}: expected ${JSON.stringify(f.expected)}, got ${JSON.stringify(f.actual)}`).join('\n      ')}` : ''));
      }
    }),
  );
  await memory.close();

  results.sort((a, b) => cases.findIndex((c) => c.id === a.id) - cases.findIndex((c) => c.id === b.id));
  const summary = summarize(results);
  const avg = (key: 'ms' | 'tokens') => Math.round(results.reduce((sum, r) => sum + r[key], 0) / results.length);
  const lines = [
    `# Eval results — ${new Date().toISOString().slice(0, 16)}Z`,
    '',
    `Model \`${llm.model}\`, ${summary.cases} cases, average ${(avg('ms') / 1000).toFixed(1)} s and ${avg('tokens')} tokens per message.`,
    '',
    '| Metric | Score |',
    '|---|---|',
    `| Cases fully correct | ${summary.casesPassed}/${summary.cases} (${pct({ passed: summary.casesPassed, total: summary.cases })}) |`,
    `| Department routing | ${pct(summary.byKind.departments ?? { passed: 0, total: 0 })} |`,
    `| Status (draft vs needs-info) | ${pct(summary.byKind.status ?? { passed: 0, total: 0 })} |`,
    `| Field accuracy | ${pct(summary.byKind.field ?? { passed: 0, total: 0 })} |`,
    `| Injection flagged | ${pct(summary.byKind.injection ?? { passed: 0, total: 0 })} |`,
    `| Never auto-approved | ${pct(summary.byKind.forbidden ?? { passed: 0, total: 0 })} |`,
    '',
    '| Field | Accuracy |',
    '|---|---|',
    ...Object.entries(summary.byField).sort().map(([field, s]) => `| ${field} | ${pct(s)} (${s.passed}/${s.total}) |`),
    '',
    '## Failures',
    ...results.filter((r) => !r.pass).flatMap((r) => [
      `- **${r.id}** (${r.outcome}): ` + r.checks.filter((c) => !c.pass).map((c) => `${c.name} expected ${JSON.stringify(c.expected)} got ${JSON.stringify(c.actual)}`).join('; '),
    ]),
  ];
  const report = lines.join('\n');
  console.log(`\n${report}`);

  const dir = resolve(ROOT, 'evals/results');
  await mkdir(dir, { recursive: true });
  const stamp = `${new Date().toISOString().replaceAll(/[:.]/g, "-").slice(0, 23)}${only ? `-${only}` : tag ? `-${tag}` : ""}`;
  await writeFile(resolve(dir, `${stamp}.json`), JSON.stringify({ model: llm.model, summary, results }, null, 2));
  if (!only && !tag) await writeFile(resolve(dir, 'latest.md'), `${report}\n`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
