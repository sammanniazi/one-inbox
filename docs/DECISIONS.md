# Decisions (lightweight ADRs)

## 001 — Monorepo with npm workspaces
apps/web (Next.js 16), apps/api (NestJS 12), packages/shared (Zod). npm because it ships with Node; no extra tooling for reviewers.

## 002 — Drizzle via @nestjs/drizzle
First-party Nest integration, SQL-like, typed, light migrations (drizzle-kit). Prisma rejected: heavier engine + slower Docker builds.

## 003 — Own agent loop on the OpenAI SDK
Full control over tool-call ordering, injection guards and retry-on-validation-failure, and easy to explain in the video. Tools defined once, exposed to both the loop and the MCP server.

## 004 — Drafts vs approved records
Agent can only create drafts. Approval is a separate staff-only endpoint. This makes "nothing saved until approved" enforceable in code, not just in the prompt.

## 005 — OpenAI as the model provider
Chosen because an OpenAI key is available. One provider covers the agent (tool calling + Structured Outputs), vision for receipts/deposit slips, and Urdu speech-to-text. Model ids come from env (`OPENAI_MODEL`, `OPENAI_STT_MODEL`), and all calls sit behind `LlmClient` / `SttClient` interfaces so tests mock them and the provider can be swapped.

## 006 — Stable Drizzle 0.45, forward-only SQL migrations
The Nest docs show the Drizzle v1 release candidate; `@nestjs/drizzle` also supports 0.35+, so we use the stable release. `drizzle-kit generate` writes SQL to `apps/api/drizzle`; a compiled script applies it, so Docker needs no dev tools. Seed data is never in a migration.

## 007 — Dues are calculated, not stored
Outstanding = installment + late fee − payments, compared with a date at query time. There is no "overdue" flag to go stale. Money is integer PKR in `bigint`.

## 008 — One approved_records table
One table with a `department` column; `fields` (jsonb) is validated by that department's Zod schema. One approve path and one immutability trigger. Six typed tables rejected: stronger column types, but six times the code.

## 009 — Safety rules enforced by the database too
Check constraints: NEEDS_INFO needs a question, APPROVED/REJECTED need a reviewer. Triggers make `approved_records` and `record_events` append-only.

## 010 — Database tests run on PGlite
In-process Postgres with the real migrations, so tests and CI need no Docker or network. The `pg` driver itself is exercised only by the migrate/seed scripts.

## 011 — Tools get a trusted context; the server sets the draft status
Tools run as `run({ db, today, messageId }, input)`: our code supplies the context, the model only the input, so it cannot pick the message or the date. `create_draft` has no status input. A follow-up question means NEEDS_INFO, otherwise PENDING_REVIEW; a missing required field without a question is rejected. IDs are checked against the database, and doubts (unverified owner or dealer, owner who does not own the plot, name that differs from the linked owner or dealer) become flags for staff.

## 012 — Lookups use one key and never guess
The strongest key given is used, with no fallback to a weaker one. Names match exactly or by trigram similarity of at least 0.45, marked `similar`. Several matches return `ambiguous`. Only the last 4 phone digits are returned, so an injected message cannot extract a number.

## 011 — In-process queue, not Redis
Messages are processed in the API process (concurrency 2) and re-queued on restart from `inbound_messages.status`. This is enough for one instance and keeps the stack at Postgres only. A re-run first removes its earlier untouched drafts, so a retry never shows staff two copies. Move to `@nestjs/bullmq` when there is more than one instance.

## 012 — Prompt changes are measured, not guessed
Every prompt version is stored on each draft (`prompt_version`) and scored with `npm run eval` against the same 36 cases before it ships: v1 80.6% → v2 97.2% → v4 100%. Each failure became a rule in the prompt or a new case.

## 013 — Web proxies the API on its own origin
The browser calls only `/api/*` on the web app, and Next.js rewrites it to the Nest API. The session cookie is first-party, `httpOnly` and `SameSite=Strict`, with no CORS needed in production and no CSRF exposure from other sites.

## ADR-014: Prompt v8, and every prompt version is run at least twice
**Context:** While recording the demo, the agent read "کزن" (cousin) as a lead's name. Fixing that (v5) showed that a single eval run hides variance: the same prompt scored 95–100% across runs.
**Decision:** Prompt v8 adds four rules: relation words are not names; the channel is never the lead source; never ask for optional fields; a bank credit is always a FINANCE payment entry, asking for the plot only when none is given. v7's wider "always ask for the plot" rule was reverted after it over-asked. `reasoning_effort` is configurable (`OPENAI_REASONING_EFFORT`), but it is off by default because gpt-5.4-mini rejects it together with function tools on Chat Completions. Each prompt version is now run at least twice and both results are kept.
**Consequence:** v8 scored 41/41 and 38/41 across two runs, so the README reports both rather than only the best run.

## ADR-015: One workspace, with a copilot that shares its state
**Context:** The first interface was a set of admin pages: a composer, a list, a review form. The AI worked out of sight, and staff copied between pages. Feedback was that it did not feel designed.
**Decision:** One screen with queue, record and copilot. The copilot is our own AG-UI agent in NestJS, connected with CopilotKit v2. The web app owns `WorkspaceState`; the agent answers with JSON Patch deltas. The runtime runs inside the API, behind the same session guard, instead of in a Next.js route, so department scoping has one implementation.
**Rejected:** CopilotKit's built-in agent (it would replace our loop and its tests); state snapshots (they overwrite what staff type during a run); frontend tools that approve (approval must be a person's click).
**Consequence:** Every change the copilot makes is visible, marked and undoable before it is saved. The runtime adds about 140 MB of memory to the API. Two agents now run for a new message, so filing one in the chat takes a second or two longer than the webhook.

## ADR-016: Etihad Town's brand, with one meaning per colour
**Decision:** The interface uses the navy and Poppins of etihadtown.com.pk and the official logo. The logo's two colours carry the two states that matter: blue for what the copilot did, green for what a person confirmed. Amber marks a missing answer, and red a rejection or an attack.
**Consequence:** The logo's bright green (`#6cc61e`) is too light for text, so it is only used as decoration; buttons and text use a darker green. Tokens live in `apps/web/src/app/globals.css`.
