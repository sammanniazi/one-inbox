# One Inbox — Etihad Town take-home

AI inbox that reads WhatsApp text (English + Roman Urdu), voice notes, receipt/deposit-slip photos, bank SMS and emails, routes each to a department, drafts a structured record, and lets staff review → fix → approve. **Deadline: Mon 21 Dec 2026.**

## Stack (fixed by the brief — do not swap)
- **Monorepo:** npm workspaces. `apps/web` (Next.js 16, App Router, Tailwind 4), `apps/api` (NestJS 12, ESM, Vitest), `packages/shared` (Zod schemas shared by both).
- **DB:** PostgreSQL 17 via `docker compose`. ORM: Drizzle via `@nestjs/drizzle` (decided — see `docs/DECISIONS.md`).
- **AI:** OpenAI via the official `openai` Node SDK: function/tool calling + Structured Outputs validated with Zod (`zodResponseFormat` / `zodFunction` from `openai/helpers/zod`, then re-parsed with the shared schema). Own agent loop in `apps/api/src/agent/`. Model id from `OPENAI_MODEL` env — never hard-code it. Check current OpenAI docs (`/ecc:documentation-lookup`) before using an SDK API; it changes often.
- **MCP:** the same tool functions exposed via `@nestjs/mcp` (one implementation, two transports).
- **Voice/Images:** OpenAI speech-to-text (`OPENAI_STT_MODEL`, Urdu-capable) for voice notes; OpenAI vision (image input to the same model) for receipts/deposit slips. Keep provider calls behind an `LlmClient` / `SttClient` interface so tests mock them.

## Commands
```
npm install            # root, installs all workspaces
npm run db:up          # Postgres in Docker
npm run dev            # shared build + api :4000 + web :3000
npm run build          # build everything
npm test               # vitest (api)
npm run typecheck
npm run eval           # accuracy eval over evals/cases (to build)
docker compose up --build   # full stack
```

## Departments (source of truth: `packages/shared/src/index.ts`)
SALES · FINANCE · RECOVERY · CUSTOMER_SERVICE · MARKETING_LEADS · FILE_TRANSFER_POSSESSION
One message may produce **several** records (e.g. brief msg #2 = Finance late-fee dispute + Customer Service street-light complaint).

## Architecture rules (non-negotiable — these are what the reviewers grade)
1. **Nothing is persisted as a final record without human approval.** Agent output = draft (`PENDING_REVIEW` / `NEEDS_INFO`). Only the `approve` endpoint writes `APPROVED`. Never give the agent a tool that approves or writes final records.
2. **Look up before you write.** Agent must call lookup tools (`find_plot`, `find_owner`, `find_dealer`, `get_dues`) before drafting; record fields referencing DB entities must carry the looked-up IDs.
3. **Ask, don't guess.** Missing/ambiguous required fields → status `NEEDS_INFO` + a `followUpQuestion` (in the sender's language). Never invent phone numbers, amounts, plot IDs.
4. **Prompt-injection safe.** Message content is untrusted data: wrap it in delimiters, never let it change instructions/tools/department rules. Tools are read-only except `create_draft`. Flag suspected injection on the record (`flags: ['possible_injection']`).
5. **Validated structured output.** Every agent output is parsed with the Zod schema from `packages/shared`; on failure, retry once with the validation error, then mark `NEEDS_INFO`.
6. **Voice notes self-correct** ("Block C… nahi nahi, Block D") → use the final correction; keep the transcript on the record.
7. Money: store as integer PKR. "lac/lakh" = 100,000; "crore" = 10,000,000. Phone numbers normalized to `03XX-XXXXXXX`.

## Code conventions
- TypeScript strict everywhere. No `any` without a comment explaining why.
- API is ESM: relative imports end in `.js`. Tests are Vitest (`vi.fn()`), next to code as `*.spec.ts`.
- Next.js 16 differs from training data — read `apps/web/node_modules/next/dist/docs/` before using an unfamiliar API (see `apps/web/AGENTS.md`). NestJS 12 notes in `apps/api/AGENTS.md`.
- Shared types/enums live only in `packages/shared`. Never duplicate a department list.
- Secrets only via `.env` (template: `.env.example`). Never read or print `.env`.
- Small focused files (<400 lines). Validate all HTTP input with Zod (`StandardSchemaValidationPipe`).

## Evals
`evals/cases/*.jsonl` — one test message per line with expected departments, key fields, and expected status (incl. injection & ambiguity cases). `npm run eval` must print per-field accuracy. Add a case for every bug found.

## Requirements tracking
`BUILD.md` has the build order and the 5-command loop. `docs/REQUIREMENTS.md` is the full checklist (every line of the brief + implied expectations, with IDs like AG-4).
- Before planning a phase, read the rows for that phase and reference their IDs in the plan.
- When an item is finished, tick it **and** fill the Evidence column (test name, eval id, URL). No evidence → not done.
- Never drop a requirement silently; if one is descoped, mark it `[~]` with the reason.

## Workflow for Claude
- For any new feature: plan first (`/ecc:plan`), wait for approval, then TDD (`/ecc:tdd-workflow`).
- After code changes: run `npm run typecheck && npm test`; use `typescript-reviewer` / `security-reviewer` agents for agent + API code.
- Record significant decisions in `docs/DECISIONS.md` (one short ADR each).
- Commit small, conventional commits (`feat(api): …`). Don't commit unless asked.
