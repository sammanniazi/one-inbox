# One Inbox — Etihad Town

An AI inbox for a housing society. It reads **WhatsApp text (English, Roman Urdu, Urdu), voice notes, photos of receipts and deposit slips, bank SMS and emails**. It routes each message to the right department, looks up the plot, owner, dealer and dues, and drafts a structured record. A staff member then **reviews, fixes and approves** it. Nothing becomes a final record without that approval.

| | |
|---|---|
| **Live app** | **https://one-inbox-api-production.up.railway.app** (runs without an OpenAI key, see below) |
| **Test logins** | one per department (below); password sent with the submission |
| **Accuracy** | Last full eval (prompt v9, `gpt-5.4-mini`, 44 cases, one run): 43/44 fully correct, 100% routing, 99.4% fields, 100% injection flagged, 0 records auto-approved. The current prompt, v10, has only had its related cases rerun, see [Accuracy evals](#accuracy-evals) |

### One screen, one shared state

| Queue | Record | Copilot |
|---|---|---|
| Every message waiting, per department | The original message and the record made from it, edited in place | For the clerk, and opens when needed. Give it a message as text, voice or photo, or tell it what to change |

The copilot is built with [CopilotKit](https://www.copilotkit.ai) over the AG-UI protocol, and it works on the same state you see:

- Paste *"Plot A-118 book kar dein…"* and the steps appear live, the record opens and the queue updates.
- Say *"token 4 lac tha"* and the Token field fills in, in **blue**: the copilot did it, and nothing is saved.
- Type in the form yourself, even while the copilot is working. It sees your unsaved change, and neither side overwrites the other.
- Say *"approve it"* and you get a card with a button. **Only your click approves.** Green always means a person confirmed it.

Shortcuts: `J` / `K` walk the queue, `/` opens the copilot and `Esc` closes it (clerk login).

### Test logins
| Department | Email |
|---|---|
| Sales | `sales@oneinbox.test` |
| Finance | `finance@oneinbox.test` |
| Recovery | `recovery@oneinbox.test` |
| Customer Service & Complaints | `customer.service@oneinbox.test` |
| Marketing & Leads | `marketing.leads@oneinbox.test` |
| File Transfer & Possession | `file.transfer.possession@oneinbox.test` |
| **Clerk** (WhatsApp, all departments, cannot approve) | `admin@oneinbox.test` |

**The clerk gathers, the department decides.** The clerk has WhatsApp and the copilot, sees every message (including spam, greetings and blocked injections), and completes requests that miss details. A complete record goes to its department by itself. Each department sees only its own complete records, with the whole exchange, and only it can approve or reject them. The clerk can close a request only while it is incomplete, for example when the sender never answers.

### About the OpenAI key
The agent needs an OpenAI API key, which is paid per use. **The live app is deployed without one.** You can sign in with each department login and search, edit, approve, reject and move the records in the queue, which were made by the real model. For the clerk login, the copilot panel says that it is switched off.

To try the copilot and the agent yourself (sign in as the clerk for the copilot):

- **Locally:** put your key in `.env` as `OPENAI_API_KEY` and follow [Run it](#run-it). The quick demo needs no database at all.
- **On the live app:** send me a key privately and I will add it to the deployment (Railway → `one-inbox-api` → Variables → `OPENAI_API_KEY`). Remove it again whenever you like.

The agent uses `gpt-5.4-mini` for text and images and `gpt-4o-transcribe` for voice notes. One message costs roughly 10–20k tokens, and a full eval about 700k (measured on 41 cases).

---

## What it does

```mermaid
flowchart LR
  subgraph In["Inbound"]
    W[WhatsApp text] --- V[Voice note] --- I[Receipt / slip photo] --- S[Bank SMS] --- E[Email .eml]
  end
  CO[Copilot chat<br/>file_message] --> Q
  WA[WhatsApp chat<br/>Baileys, local only] --> Q
  In -->|POST /messages · /webhooks/whatsapp · MCP submit_message| Q[(inbound_messages<br/>QUEUED)]
  Q --> P{Pre-process}
  P -->|audio| STT[OpenAI speech-to-text<br/>Urdu prompt]
  P -->|image| VIS[OpenAI vision<br/>transcribe only]
  P -->|.eml| EM[MIME parser]
  STT & VIS & EM --> A
  P -->|text| A[Agent loop<br/>OpenAI tool calling]
  A <-->|read-only| T[find_plot · find_owner · find_dealer<br/>find_customer · get_dues · get_payments]
  A -->|only write tool| D[create_draft]
  D --> DR[(record_drafts<br/>PENDING_REVIEW / NEEDS_INFO)]
  DR -->|details missing| CL[Clerk<br/>chats · copilot]
  DR -->|complete| UI[Department<br/>queue · record]
  CL -->|sender replied| FU[Answer → agent redrafts]
  FU --> A
  CO <-->|AG-UI shared state| CL
  UI -->|human clicks Approve| AP[(approved_records<br/>append-only)]
```

1. **Ingest:** a linked WhatsApp number (local only), the copilot (text, voice note, photo), `POST /webhooks/whatsapp` (shared secret), or the MCP tool `submit_message`. Duplicates are flagged `possible_duplicate`: the same text, the same file (sha256), or **the same payment arriving twice**. For example, a voice note saying "I paid 5 lakh" followed by the deposit slip: same plot, same amount, within 14 days.
2. **Read:**
   - Voice notes go through OpenAI speech-to-text with an Urdu / Roman Urdu prompt.
   - Photos go through OpenAI vision, which is told to *transcribe only* and never follow text in the image.
   - Emails are parsed (headers, multipart, quoted-printable).
   - The transcript is kept on the record.
3. **Agent loop** (`apps/api/src/agent/agent.ts`, own loop on the OpenAI SDK, strict function tools):
   - **Lookups first:** `find_plot`, `find_owner`, `find_dealer`, `find_customer`, `get_dues` and `get_payments` are all read-only.
   - Then `create_draft`, once per department. One message can produce several records; for example, brief message #2 becomes Finance (late-fee dispute) + Customer Service (street light).
   - Then `finish` (`drafted` / `no_action`).
4. **Ask, don't guess:** when a required field is missing, a plot is ambiguous or unknown, or the message contradicts the database, the draft becomes `NEEDS_INFO`. It carries a follow-up question **in the sender's language and script**. It asks for every missing required detail in one question, and never for optional ones. On WhatsApp the question is sent and the answer read automatically; for other channels the clerk pastes the reply. Then the agent redrafts.
5. **Review:** staff see the original message (audio player or image) beside the editable fields. Missing fields are highlighted, flags are shown, and "How this was drafted" lists every lookup with its input and result. Edits can be typed or asked for in the chat. Staff can **Approve / Reject (with reason) / Move to another department**. Every edit is written to an audit trail.
6. **Approve:** a transaction locks the draft, re-validates it with the department's Zod schema, checks the required fields, and writes `approved_records`. A database trigger makes that table append-only.

### Example (brief message #5, voice note)
> "…Unhein Block C mein… nahi nahi, Block D mein 10 marla chahiye, budget 75 se 80 lac."

→ **Marketing & Leads**, `NEEDS_INFO`: `block: "D"` (the final correction), `size_marla: 10`, `budget_min_pkr: 7,500,000`, `budget_max_pkr: 8,000,000`. The follow-up asks, in Roman Urdu, for the lead's name and phone number.

---

## Shared state: how the copilot and the screen stay in step

```mermaid
sequenceDiagram
  participant S as Staff
  participant W as Workspace store (web)
  participant C as CopilotAgent (NestJS)
  participant I as Intake agent
  S->>W: types in a field
  W->>C: message + full state, with every run
  C->>C: checks the state, reads the open record again
  C->>I: file_message
  I-->>W: STATE_DELTA /activity, one per step
  C-->>W: STATE_DELTA /recordId, /view, /edits/7/token_pkr
  S->>W: presses Approve
  W->>W: PATCH edits, POST /approve (staff session)
```

- **One contract:** `WorkspaceState` in `packages/shared/src/workspace.ts` holds the queue view, open record, unsaved edits (each marked `copilot` or `staff`) and live activity. Both sides validate it.
- **The web app owns the state.** The copilot sends JSON Patch deltas for single paths, never a whole snapshot, so an edit typed during a run survives (`apps/web/src/lib/workspace-reducer.ts`).
- **The copilot is our own agent** (`apps/api/src/copilot/`), an AG-UI `AbstractAgent` inside NestJS. CopilotKit carries the events and draws the messages. It reuses the intake agent and the same read-only lookups, so there is still one implementation of each tool.
- **It never writes a record.** `edit_record` proposes values, checked with the department's Zod schema. `propose_decision` draws a card. Saving and approving are ordinary staff requests from the browser.

---

## Safety design

| Rule | How it is enforced |
|---|---|
| Nothing final without a human | Neither the intake agent nor the copilot has an **approve tool**. `create_draft` can only make `PENDING_REVIEW` / `NEEDS_INFO`, and the **server** decides which. `APPROVED` is written only by `POST /drafts/:id/approve` (staff session, inside a transaction). `approved_records` and `record_events` are append-only via Postgres triggers. Every eval case also asserts "never auto-approved". |
| Look up before writing | The prompt requires lookups first. `create_draft` stores the looked-up IDs (`plot_id`, `owner_id`, …), and the tool trace is saved on every draft so reviewers can see what was checked. |
| Ask, don't guess | The server recomputes `missingRequiredFields()` from the shared schema. A draft with missing required fields can't be approved. The prompt forbids inventing phones, amounts or plot codes. |
| Prompt injection | Message content is fenced in `<message>` tags, with any fence tags in the content stripped, and treated as data. A server-side detector (English, Roman Urdu, Urdu script) adds `possible_injection`, whatever the model does. Image and voice transcription prompts say to ignore embedded instructions. Tools are read-only except `create_draft`, and even a fully hijacked model can only make a *draft*. 6 injection eval cases cover direct, Roman Urdu, inside OCR, inside a voice note, mixed with a real request, and data exfiltration. |
| Bank details | Account, IBAN, card and CNIC numbers are replaced with `****4321` in all text sent to OpenAI, for the inbox agent and the copilot. Our database keeps the original. A photo or voice note still goes to OpenAI once to be read, so a number inside it is seen in that call. See ADR-021. |
| Validated structured output | Tool arguments are strict JSON Schema generated from the shared Zod schemas, then **re-parsed with Zod**. Invalid arguments go back to the model as an error to fix. If the model fails, the message is marked `FAILED` (retry button), not half-saved. |
| Copilot cannot misreport a message | What it files must appear word for word in what the user typed, otherwise the tool refuses. Edits are all-or-nothing, and an error is returned with the allowed values. |
| Department isolation | Every drafts, messages and attachments route checks the session's department, incomplete records stay with the clerk, only a department can approve, and the WhatsApp and copilot routes accept the clerk only. Chat uploads are signed links that work only for the person who attached them, and only the three CopilotKit routes the chat uses are exposed. Other departments' drafts return 404. |
| Money and phones | Integer PKR (`lac/lakh` = 100,000, `crore` = 10,000,000). Phones normalized to `03XX-XXXXXXX`. |

---

## Accuracy evals

`evals/cases.json` has 47 test messages with expected departments, statuses and key fields:
- the 5 brief messages
- Urdu script, Roman Urdu and voice self-corrections
- deposit slips and transfer screenshots, bank SMS and emails
- possession and NDC requests
- sold and ambiguous plots, missing phone numbers, vague dates
- spam and greetings
- 6 prompt-injection attacks
- **5 real media files** in [`samples/media/`](samples/media): an Urdu voice note with a self-correction, a Roman Urdu payment voice note, a voice note hiding an injection, a Meezan Bank deposit slip photo, and an Urdu/English cash receipt photo written with Pakistani-style commas (2,50,000). These go through the real speech-to-text and vision calls, just like production.

```
npm run eval                       # all cases, writes evals/results/latest.md
npm run eval -- --tag injection    # one tag
npm run eval -- --case brief-2     # one case
```

The eval runs the **real agent and model** against a seeded in-memory Postgres (PGlite), so it is reproducible and never touches the real database. Each change to the prompt was measured:

| Version | Cases fully correct | Routing | Status | Fields | Injection flagged | What changed |
|---|---|---|---|---|---|---|
| v1 | 29/36 (80.6%) | 94.3% | 90.9% | 98.6% | 100% | baseline |
| v2 | 35/36 (97.2%) | 100% | 100% | 99.3% | 100% | multi-department rule, payment-method mapping, "never ask for proof" |
| v3 | — | | | | | vague timing ("jald", "agle hafte") → null + follow-up |
| **v4** | **36/36 (100%)** | **100%** | **100%** | **100%** | **100%** | orders aimed at the system are never drafted as customer requests |
| v4 + media | **41/41 (100%)** | 100% | 100% | 100% | 100% | added 5 real voice/photo cases (`prompt-v4-with-media.md`) |
| v5–v7 | 85–95% | | | | | relation words ("cousin") are not names; never ask for optional fields; bank credits are always FINANCE. v7 over-asked for plots, so it was reverted (`prompt-v5.md` … `prompt-v7-run2.md`) |
| **v8** | **41/41 · 38/41** (2 runs) | 100 · 97.5% | 100 · 97.3% | 100 · 99.4% | 100 · 100% | ask for the plot only when none is given (`prompt-v8-run1.md`, `prompt-v8-run2.md`) |
| v8 + WhatsApp | 40/42 · **42/42** (2 runs) | 97.6 · 100% | 94.7 · 100% | 98.7 · 100% | 100 · 100% | same prompt, one WhatsApp booking case added (`prompt-v8-whatsapp-run1.md`, `prompt-v8-whatsapp-run2.md`) |
| v9 | 43/44 (1 run) | 100% | 100% | 99.4% | 100% | no question for optional details, so complete records reach the department; two cases for answers (`prompt-v9-run1.md`; `prompt-v9-before-fix.md` is an earlier draft of it) |
| v10 | not run in full | | | | | records only what the sender said (no size or price from the plot list, no sender's number as the client's) and asks for every required detail in one question; no bank details copied from old payments; bank numbers masked. Only the Sales, WhatsApp and Finance cases were rerun while it was written, all passed; `bank-details-masked` is new and was tried by hand |

The model is not deterministic: the same prompt scores slightly differently from run to run, so versions up to v8 were run at least twice and both results are kept. v9 has one full run; the cases it changed were repeated six times each.

Full reports: [`evals/results/`](evals/results). The model is set by `OPENAI_MODEL` and is never hard-coded. The average message takes about 5 s and about 16k tokens.

---

## MCP server

The agent's tool functions are exposed over MCP (Streamable HTTP) at `POST /mcp` on the API (`/api/mcp` through the web app, as on the live deployment) with `Authorization: Bearer $MCP_TOKEN`. It is **one implementation with two transports**.

- Read-only tools: `find_plot`, `find_owner`, `find_dealer`, `find_customer`, `get_dues`, `get_payments`
- `submit_message`: puts a message into the inbox and returns the drafts the agent made. They are still drafts that need staff approval.
- There is deliberately **no** approve or write-record tool.

```
claude mcp add --transport http one-inbox https://one-inbox-api-production.up.railway.app/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"
```
```json
{ "mcpServers": { "one-inbox": { "type": "http", "url": "https://one-inbox-api-production.up.railway.app/api/mcp",
    "headers": { "Authorization": "Bearer <MCP_TOKEN>" } } } }
```

---

## Run it

**Docker (full stack: Postgres 18 + API + web):**
```
cp .env.example .env     # set OPENAI_API_KEY, OPENAI_MODEL, SEED_USER_PASSWORD (8+ chars), SESSION_SECRET
docker compose up --build
# open http://localhost:3000 — the API migrates and seeds itself on start
```

**Quick demo (no database to install):** runs the API on a fresh in-memory Postgres (PGlite) with the seed data and the real OpenAI model. All test logins use the password `oneinbox-demo`.
```
npm install && npm run build -w @one-inbox/shared && npm run build -w @one-inbox/api
npm run demo -w @one-inbox/api        # API on :4000 (data is gone when it stops)
npm run dev -w @one-inbox/web          # web on :3000
```

**Messages to try:** [`samples/TEST-GUIDE.md`](samples/TEST-GUIDE.md) walks through every department, [`samples/DEMO-MESSAGES.txt`](samples/DEMO-MESSAGES.txt) has text messages to copy, and [`samples/media/`](samples/media) has receipts and voice notes. All plots, owners and dues are made-up seed data.

**With WhatsApp (optional, local only):** set `WHATSAPP_ENABLED=true` before starting the API. Sign in as the clerk, open **WhatsApp** in the header, choose **Show the QR code**, and scan it from *Linked devices* on the phone. To take messages from certain numbers only, list them in `WHATSAPP_ONLY_FROM`; everything else is dropped before it is stored or read by the AI. Use a spare number: [Baileys](https://github.com/WhiskeySockets/Baileys) is an unofficial connection and WhatsApp can block the number. New messages appear under **WhatsApp chats** and become drafts. The AI asks the sender for missing details, at most twice per request, and the clerk can reply or switch this off per chat. While the AI works on a message, the chat shows each step live. Approval is still a person's click, in the department. See ADR-017 and ADR-019.

**Local dev (any Postgres, e.g. Neon):**
```
npm install
npm run db:up            # or point DATABASE_URL at Neon
npm run build -w @one-inbox/shared && npm run build -w @one-inbox/api
npm run db:migrate -w @one-inbox/api && npm run db:seed -w @one-inbox/api
npm run dev              # api :4000, web :3000
```

**Checks:**
```
npm run typecheck && npm run lint && npm test     # 329 unit/integration tests
npm run test:e2e -w @one-inbox/api                # HTTP e2e: auth, scoping, approve, upload, copilot, MCP
npm run eval                                      # accuracy against the real model
```
CI (`.github/workflows/ci.yml`) runs typecheck, lint, tests, e2e, build and both Docker images.

**Deploy:** the live app runs on Railway as **one container** built from the root `Dockerfile`: `deploy/start.mjs` migrates and seeds the database, then runs the API on `127.0.0.1:4000` and the web app on the public port. The database is Neon, and attachments are kept in Postgres (`ATTACHMENT_STORE=db`) because the container disk is wiped on every deploy. Settings: `DATABASE_URL`, `SEED_USER_PASSWORD`, `SESSION_SECRET`, `MCP_TOKEN`, `WEBHOOK_SECRET`, `WEB_ORIGIN`, `RAILWAY_DOCKERFILE_PATH=Dockerfile`, health check `/api/health`. Two separate services also work (`apps/api/Dockerfile` + `apps/web/Dockerfile`, as in `render.yaml` and Docker Compose). Either way the browser only calls `/api/*` on the web origin and Next.js rewrites it to the API, so the session cookie stays first-party.

---

## Stack
- **Web:** Next.js 16 (App Router, Cache Components), React 19, Tailwind 4, CopilotKit v2, Etihad Town brand tokens in `globals.css`, Noto Nastaliq Urdu with `dir="auto"` for Urdu text
- **API:** NestJS 12 (ESM), Drizzle ORM via `@nestjs/drizzle`, PostgreSQL (`pg_trgm` for fuzzy name matching), jose session JWT in an httpOnly cookie, bcrypt
- **Copilot:** AG-UI agent behind the CopilotKit runtime, inside NestJS (no CopilotKit cloud, telemetry off)
- **AI:** OpenAI SDK, Chat Completions with strict function tools, `gpt-4o-transcribe` for speech-to-text, vision on the same model. Providers sit behind `LlmClient` / `SttClient` / `VisionClient` interfaces, so tests use a scripted fake.
- **Shared:** Zod 4 schemas in `packages/shared`, the single source for departments, record fields, required fields and tool I/O, used by the API, the UI form builder and the evals
- **Tests:** Vitest. PGlite runs real Postgres in-process for DB tests, e2e and evals.

```
apps/web          Next.js workspace: queue, record and copilot on one screen
apps/api          NestJS API: intake agent, copilot, tools, ingestion, auth, drafts, MCP, evals
packages/shared   Zod schemas shared by both
evals/            cases.json + results/
docs/             DECISIONS.md (ADRs), REQUIREMENTS.md (checklist with evidence)
```

## Limitations and next steps
- WhatsApp is linked through Baileys, which is unofficial and switched off on the live site. Production should use the official Cloud API behind the same `ChatTransport` interface. The separate webhook takes a simple JSON shape (`from`, `name`, `text`, base64 media).
- The queue runs in-process (concurrency 2, re-queued on restart). At higher volume it would move to BullMQ / `@nestjs/bullmq`.
- Uploads go to local disk (`UPLOAD_DIR`). In production that would be S3-compatible storage.
- Follow-up questions are sent automatically only for WhatsApp chats. For other channels staff send them. Two eval cases cover answers to a question.
- Sessions are 12-hour signed cookies with no server-side revocation; a production version would re-check the user on each request.
- Chats live in memory: reloading the page starts a new one. Records, messages and edits history are in Postgres.
- The eval set is 47 hand-written cases and covers the intake agent. The copilot is covered by unit tests with a scripted model, not yet by evals. Real traffic should be sampled into it continuously; every bug becomes a case.

## How I built this with AI
I used Claude Code with the ECC (everything-claude-code) workflow:
- `CLAUDE.md` holds the non-negotiable rules, and `docs/REQUIREMENTS.md` breaks the brief into a checklist with IDs.
- `/ecc:plan` produced a plan per phase. `/ecc:tdd-workflow` drove database, tools and agent work test-first, with a scripted fake LLM for the agent loop.
- The **eval harness** was built before tuning the prompt, so every prompt change was measured (80.6% → 97.2% → 100%) rather than guessed.
- The ECC `security-reviewer` and `typescript-reviewer` agents reviewed the API, agent and UI. Their findings were fixed, each with a test where it made sense. Examples: a retry could duplicate drafts, sender names were not fenced from the prompt, login limits could be bypassed, and the message-status endpoint leaked across departments.
- Decisions are recorded as short ADRs in `docs/DECISIONS.md`.
