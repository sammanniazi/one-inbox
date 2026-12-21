import type { Department, MessageChannel } from '@one-inbox/shared';
import { inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../db/database.js';
import { draftRecords } from '../db/schema/index.js';
import { TOOLS } from '../tools/registry.js';
import type { AgentTool } from '../tools/tool.js';
import { detectInjection } from './injection.js';
import type { ChatMessage, ImagePart, LlmClient, LlmUsage, ToolSpec } from './llm.js';
import { PROMPT_VERSION, SYSTEM_PROMPT } from './prompt.js';

export const DEFAULT_MAX_STEPS = 12;

const FinishInput = z.strictObject({
  outcome: z.enum(['drafted', 'no_action']),
  note: z.string().describe('One short sentence: what you drafted, or why nothing was drafted.'),
});

export interface AgentMessage {
  readonly id: number;
  readonly channel: MessageChannel;
  readonly sender: string | null;
  readonly senderName: string | null;
  /** Typed text, email body or SMS. */
  readonly text: string | null;
  /** Voice transcript or text read from images. */
  readonly extractedText: string | null;
  readonly receivedAt: Date;
  /** Earlier message and the follow-up question this one answers. */
  readonly thread?: {
    /** The first message and any earlier questions and answers. */
    readonly originalText: string;
    readonly question: string;
    /** Departments whose draft waits for this answer; the others are already filed. */
    readonly waitingFor?: readonly Department[];
  } | null;
  /** Server-side flags already raised on the message (e.g. possible_duplicate), copied onto its drafts. */
  readonly flags?: readonly string[];
  /** Optional images passed straight to a vision-capable model. */
  readonly images?: readonly ImagePart[];
}

export interface TraceEntry {
  step: number;
  tool: string;
  input: unknown;
  output?: unknown;
  error?: string;
  ms: number;
}

export interface AgentResult {
  outcome: 'DRAFTED' | 'NO_ACTION' | 'FAILED';
  draftIds: number[];
  note: string | null;
  flags: string[];
  trace: TraceEntry[];
  usage: LlmUsage & { steps: number; ms: number; model: string; promptVersion: string };
}

/** A tool call starting or ending, for callers that show the run live. */
export type AgentProgress =
  | { readonly phase: 'start'; readonly id: string; readonly tool: string; readonly input: unknown }
  | { readonly phase: 'end'; readonly id: string; readonly tool: string; readonly entry: TraceEntry };

export interface AgentDeps {
  readonly onProgress?: (progress: AgentProgress) => void;
  readonly db: Database;
  readonly llm: LlmClient;
  /** Today in Pakistan as YYYY-MM-DD; injected so evals can fix the date. */
  readonly today: string;
  readonly maxSteps?: number;
  readonly tools?: readonly AgentTool[];
}

export function toolSpecs(tools: readonly AgentTool[]): ToolSpec[] {
  const spec = (name: string, description: string, schema: z.ZodType): ToolSpec => {
    const { $schema: _ignored, ...parameters } = z.toJSONSchema(schema, { io: 'input' });
    return { name, description, parameters };
  };
  return [
    ...tools.map((tool) => spec(tool.name, tool.description, tool.inputSchema)),
    spec('finish', 'Call last, once, when every needed draft has been created (or none is needed).', FinishInput),
  ];
}

/** Sender fields sit outside the fence, so they are cut to one short line without tags. */
const oneLine = (value: string | null) => (value ?? '').replaceAll(/[\r\n<>]/g, ' ').trim().slice(0, 80);

/** Wraps untrusted content so the model can tell data from instructions. */
export function renderMessage(message: AgentMessage, today: string): string {
  const fence = (value: string) => value.replaceAll(/<\/?\s*message\s*>/gi, '[tag removed]');
  const lines = [
    `Channel: ${message.channel}`,
    `Sender: ${oneLine(message.sender) || 'unknown'}${message.senderName ? ` (${oneLine(message.senderName)})` : ''}`,
    `Received: ${pakistanToday(message.receivedAt)} (today is ${today})`,
  ];
  if (message.thread) {
    lines.push(
      'This message answers a follow-up question about an earlier message.',
      '<message>',
      `Earlier message: ${fence(message.thread.originalText)}`,
      `Our question: ${fence(message.thread.question)}`,
      `Sender's answer: ${fence([message.text, message.extractedText].filter(Boolean).join('\n'))}`,
      '</message>',
    );
    if (message.thread.waitingFor?.length) {
      lines.push(
        `Waiting for this answer: ${message.thread.waitingFor.join(', ')}. Draft each of these again in full, using the earlier message and the answer. ` +
          'Everything else in the earlier message is already filed: do not draft it again. ' +
          'If the answer raises something new, draft that as well.',
      );
    }
  } else {
    lines.push('<message>', fence(message.text ?? ''));
    if (message.extractedText) lines.push(`[Text read from attachment]\n${fence(message.extractedText)}`);
    lines.push('</message>');
  }
  return lines.join('\n');
}

export async function runAgent(deps: AgentDeps, message: AgentMessage): Promise<AgentResult> {
  const started = Date.now();
  const tools = deps.tools ?? TOOLS;
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const specs = toolSpecs(tools);
  const maxSteps = deps.maxSteps ?? DEFAULT_MAX_STEPS;
  const context = { db: deps.db, today: deps.today, messageId: message.id };

  const fullText = [message.text, message.extractedText, message.thread?.originalText].filter(Boolean).join('\n');
  const flags = [...new Set([...(message.flags ?? []), ...(detectInjection(fullText) ? ['possible_injection'] : [])])];

  const userText = renderMessage(message, deps.today);
  const history: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: message.images?.length ? [{ type: 'text', text: userText }, ...message.images] : userText,
    },
  ];
  const trace: TraceEntry[] = [];
  const draftIds: number[] = [];
  const usage = { inputTokens: 0, outputTokens: 0 };
  let finish: z.infer<typeof FinishInput> | null = null;
  let nudged = false;
  let step = 0;

  try {
    while (step < maxSteps && finish === null) {
      step += 1;
      const response = await deps.llm.chat(history, specs);
      usage.inputTokens += response.usage.inputTokens;
      usage.outputTokens += response.usage.outputTokens;
      history.push({ role: 'assistant', content: response.content, toolCalls: response.toolCalls });

      if (response.toolCalls.length === 0) {
        if (nudged) break;
        nudged = true;
        history.push({ role: 'user', content: 'Use the tools: create the drafts that are needed, then call finish.' });
        continue;
      }

      // Lookups are independent, so run a step's calls together; create_draft calls are cheap.
      const results = await Promise.all(
        response.toolCalls.map(async (call) => {
          const t0 = Date.now();
          const entry: TraceEntry = { step, tool: call.name, input: safeJson(call.arguments), ms: 0 };
          deps.onProgress?.({ phase: 'start', id: call.id, tool: call.name, input: entry.input });
          try {
            if (call.name === 'finish') {
              finish = FinishInput.parse(entry.input);
              entry.output = { ok: true };
            } else {
              const tool = byName.get(call.name);
              if (!tool) throw new Error(`Unknown tool "${call.name}"`);
              entry.output = await tool.run(context, entry.input);
              const created = entry.output as { result?: string; draft_id?: number | null };
              if (tool.name === 'create_draft' && created.result === 'created' && created.draft_id && !draftIds.includes(created.draft_id)) {
                draftIds.push(created.draft_id);
              }
            }
          } catch (error) {
            entry.error = describeError(error);
          }
          entry.ms = Date.now() - t0;
          trace.push(entry);
          deps.onProgress?.({ phase: 'end', id: call.id, tool: call.name, entry });
          return { call, entry };
        }),
      );
      for (const { call, entry } of results) {
        history.push({
          role: 'tool',
          toolCallId: call.id,
          content: JSON.stringify(entry.error ? { error: entry.error } : entry.output),
        });
      }
    }
  } catch (error) {
    return finalize(deps, 'FAILED', draftIds, `Model call failed: ${describeError(error)}`, flags, trace, {
      ...usage, step, started,
    });
  }

  const finished = finish as z.infer<typeof FinishInput> | null;
  const outcome = draftIds.length > 0 ? 'DRAFTED' : finished?.outcome === 'no_action' ? 'NO_ACTION' : 'FAILED';
  const note =
    finished?.note ?? (step >= maxSteps ? `Stopped after ${maxSteps} steps without finishing.` : 'The model stopped without finishing.');
  return finalize(deps, outcome, draftIds, note, flags, trace, { ...usage, step, started });
}

async function finalize(
  deps: AgentDeps,
  outcome: AgentResult['outcome'],
  draftIds: number[],
  note: string | null,
  flags: string[],
  trace: TraceEntry[],
  run: LlmUsage & { step: number; started: number },
): Promise<AgentResult> {
  trace.sort((a, b) => a.step - b.step);
  if (draftIds.length > 0) {
    // The agent writes only its own run metadata onto the drafts it just created.
    await deps.db
      .update(draftRecords)
      .set({
        toolTrace: trace,
        model: deps.llm.model,
        promptVersion: PROMPT_VERSION,
        ...(flags.length > 0 && {
          flags: sql`(select array(select distinct unnest(${draftRecords.flags} || ${sql.param(flags)}::text[])))`,
        }),
      })
      .where(inArray(draftRecords.id, draftIds));
  }
  return {
    outcome,
    draftIds,
    note,
    flags,
    trace,
    usage: {
      inputTokens: run.inputTokens,
      outputTokens: run.outputTokens,
      steps: run.step,
      ms: Date.now() - run.started,
      model: deps.llm.model,
      promptVersion: PROMPT_VERSION,
    },
  };
}

export function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { _unparsed: text.slice(0, 2000) };
  }
}

export function describeError(error: unknown): string {
  if (error instanceof z.ZodError) {
    return `Invalid arguments: ${error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ')}`;
  }
  return error instanceof Error ? error.message : String(error);
}

/** Today in Pakistan, YYYY-MM-DD. */
export function pakistanToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(now);
}
