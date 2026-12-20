# One Inbox — Etihad Town

An AI inbox for a housing society. It reads **WhatsApp text (English, Roman Urdu, Urdu), voice notes, photos of receipts and deposit slips, bank SMS and emails**. It routes each message to the right department, looks up the plot, owner, dealer and dues, and drafts a structured record. A staff member then **reviews, fixes and approves** it. Nothing becomes a final record without that approval.

| | |
|---|---|
| **Live app** | **https://one-inbox-api-production.up.railway.app** (runs without an OpenAI key, see below) |
| **Demo video** | [Watch it below](#demo-video) (4.5 min, plays on this page) |
| **Test logins** | one per department (below); password sent with the submission |
| **Accuracy** | 41 eval cases, including 5 real voice notes and photos (prompt v8, `gpt-5.4-mini`): best run 41/41; averaged over 2 runs 97.6% fully correct, 98.8% routing, 99.7% fields, 100% injection flagged, 0 records auto-approved |

### Demo video

https://github.com/user-attachments/assets/07831241-11eb-47f8-a507-037d413f29ef

It was recorded on the real model (my own OpenAI key), with nothing mocked: text, voice notes, receipts and slips, routing, follow-up questions, review, fixing and approval.

### Test logins
| Department | Email |
|---|---|
| Sales | `sales@oneinbox.test` |
| Finance | `finance@oneinbox.test` |
| Recovery | `recovery@oneinbox.test` |
| Customer Service & Complaints | `customer.service@oneinbox.test` |
| Marketing & Leads | `marketing.leads@oneinbox.test` |
| File Transfer & Possession | `file.transfer.possession@oneinbox.test` |
| Admin (all departments, all messages) | `admin@oneinbox.test` |

Each department login sees only its own drafts. Admin sees everything, including messages that produced no draft (spam, greetings, blocked injections).

### About the OpenAI key
The agent needs an OpenAI API key, which is paid per use. **The live app is deployed without one**, so you can open it, sign in with each department login and look around, but a message you send is saved and marked *failed* instead of being read. The New message page says so at the top.

The demo video was recorded with my own key, on the real model, with nothing mocked. To try the agent yourself:

- **On the live app:** send me your OpenAI API key privately and I will add it to the deployment (Railway → `one-inbox-api` → Variables → `OPENAI_API_KEY`). Messages that already failed can be retried from **All messages**. Remove the key again whenever you like.
- **Locally:** put your key in `.env` as `OPENAI_API_KEY` and follow [Run it](#run-it). The quick demo needs no database at all.

The agent uses `gpt-5.4-mini` for text and images and `gpt-4o-transcribe` for voice notes. One message costs roughly 10–20k tokens, and the full 41-case eval about 700k.

---

## What it does

```mermaid
flowchart LR
  subgraph In["Inbound"]
    W[WhatsApp text] --- V[Voice note] --- I[Receipt / slip photo] --- S[Bank SMS] --- E[Email .eml]
  end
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
  DR --> UI[Staff inbox<br/>review · edit · re-route]
  UI -->|human clicks Approve| AP[(approved_records<br/>append-only)]
  UI -->|sender replied| FU[Follow-up answer → agent redrafts]
```

1. **Ingest:** paste or upload in the web app, `POST /webhooks/whatsapp` (shared secret), or the MCP tool `submit_message`. Duplicates are flagged `possible_duplicate`: the same text, the same file (sha256), or **the same payment arriving twice**. For example, a voice note saying "I paid 5 lakh" followed by the deposit slip: same plot, same amount, within 14 days.
2. **Read:**
   - Voice notes go through OpenAI speech-to-text with an Urdu / Roman Urdu prompt.
   - Photos go through OpenAI vision, which is told to *transcribe only* and never follow text in the image.
   - Emails are parsed (headers, multipart, quoted-printable).
   - The transcript is kept on the record.
3. **Agent loop** (`apps/api/src/agent/agent.ts`, own loop on the OpenAI SDK, strict function tools):
   - **Lookups first:** `find_plot`, `find_owner`, `find_dealer`, `find_customer`, `get_dues` and `get_payments` are all read-only.
   - Then `create_draft`, once per department. One message can produce several records; for example, brief message #2 becomes Finance (late-fee dispute) + Customer Service (street light).
   - Then `finish` (`drafted` / `no_action`).
4. **Ask, don't guess:** when a required field is missing, a plot is ambiguous or unknown, or the message contradicts the database, the draft becomes `NEEDS_INFO`. It carries a follow-up question **in the sender's language and script**. Staff paste the reply and the agent redrafts.
5. **Review:** staff see the original message (audio player or image) beside the editable fields. Missing fields are highlighted, flags are shown, and the full tool trace (inputs, outputs, timings, tokens) is visible. Staff can **Approve / Reject (with reason) / Move to another department**. Every edit is written to an audit trail.
6. **Approve:** a transaction locks the draft, re-validates it with the department's Zod schema, checks the required fields, and writes `approved_records`. A database trigger makes that table append-only.

### Example (brief message #5, voice note)
> "…Unhein Block C mein… nahi nahi, Block D mein 10 marla chahiye, budget 75 se 80 lac."

→ **Marketing & Leads**, `NEEDS_INFO`: `block: "D"` (the final correction), `size_marla: 10`, `budget_min_pkr: 7,500,000`, `budget_max_pkr: 8,000,000`. The follow-up asks, in Roman Urdu, for the lead's name and phone number.

---

## Safety design

| Rule | How it is enforced |
|---|---|
| Nothing final without a human | The agent has **no approve tool**. `create_draft` can only make `PENDING_REVIEW` / `NEEDS_INFO`, and the **server** decides which. `APPROVED` is written only by `POST /drafts/:id/approve` (staff session, inside a transaction). `approved_records` and `record_events` are append-only via Postgres triggers. Every eval case also asserts "never auto-approved". |
| Look up before writing | The prompt requires lookups first. `create_draft` stores the looked-up IDs (`plot_id`, `owner_id`, …), and the tool trace is saved on every draft so reviewers can see what was checked. |
| Ask, don't guess | The server recomputes `missingRequiredFields()` from the shared schema. A draft with missing required fields can't be approved. The prompt forbids inventing phones, amounts or plot codes. |
| Prompt injection | Message content is fenced in `<message>` tags, with any fence tags in the content stripped, and treated as data. A server-side detector (English, Roman Urdu, Urdu script) adds `possible_injection`, whatever the model does. Image and voice transcription prompts say to ignore embedded instructions. Tools are read-only except `create_draft`, and even a fully hijacked model can only make a *draft*. 6 injection eval cases cover direct, Roman Urdu, inside OCR, inside a voice note, mixed with a real request, and data exfiltration. |
| Validated structured output | Tool arguments are strict JSON Schema generated from the shared Zod schemas, then **re-parsed with Zod**. Invalid arguments go back to the model as an error to fix. If the model fails, the message is marked `FAILED` (retry button), not half-saved. |
| Department isolation | Every drafts, messages and attachments route checks the session's department. Other departments' drafts return 404. |
| Money and phones | Integer PKR (`lac/lakh` = 100,000, `crore` = 10,000,000). Phones normalized to `03XX-XXXXXXX`. |

---

## Accuracy evals

`evals/cases.json` has 41 test messages with expected departments, statuses and key fields:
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

The model is not deterministic: the same prompt scores slightly differently from run to run, so each version is run at least twice and both results are kept.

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
npm run typecheck && npm run lint && npm test     # 214 unit/integration tests
npm run test:e2e -w @one-inbox/api                # HTTP e2e: auth, scoping, approve, upload, MCP
npm run eval                                      # accuracy against the real model
```
CI (`.github/workflows/ci.yml`) runs typecheck, lint, tests, e2e, build and both Docker images.

**Deploy:** the live app runs on Railway as **one container** built from the root `Dockerfile`: `deploy/start.mjs` migrates and seeds the database, then runs the API on `127.0.0.1:4000` and the web app on the public port. The database is Neon, and attachments are kept in Postgres (`ATTACHMENT_STORE=db`) because the container disk is wiped on every deploy. Settings: `DATABASE_URL`, `SEED_USER_PASSWORD`, `SESSION_SECRET`, `MCP_TOKEN`, `WEBHOOK_SECRET`, `WEB_ORIGIN`, `RAILWAY_DOCKERFILE_PATH=Dockerfile`, health check `/api/health`. Two separate services also work (`apps/api/Dockerfile` + `apps/web/Dockerfile`, as in `render.yaml` and Docker Compose). Either way the browser only calls `/api/*` on the web origin and Next.js rewrites it to the API, so the session cookie stays first-party.

---

## Stack
- **Web:** Next.js 16 (App Router, Cache Components), React 19, Tailwind 4, Noto Nastaliq Urdu with `dir="auto"` for Urdu text
- **API:** NestJS 12 (ESM), Drizzle ORM via `@nestjs/drizzle`, PostgreSQL (`pg_trgm` for fuzzy name matching), jose session JWT in an httpOnly cookie, bcrypt
- **AI:** OpenAI SDK, Chat Completions with strict function tools, `gpt-4o-transcribe` for speech-to-text, vision on the same model. Providers sit behind `LlmClient` / `SttClient` / `VisionClient` interfaces, so tests use a scripted fake.
- **Shared:** Zod 4 schemas in `packages/shared`, the single source for departments, record fields, required fields and tool I/O, used by the API, the UI form builder and the evals
- **Tests:** Vitest. PGlite runs real Postgres in-process for DB tests, e2e and evals.

```
apps/web          Next.js staff inbox (login, inbox, composer, review, approved, all messages)
apps/api          NestJS API: agent loop, tools, ingestion, auth, drafts, MCP, evals
packages/shared   Zod schemas shared by both
evals/            cases.json + results/
docs/             DECISIONS.md (ADRs), REQUIREMENTS.md (checklist with evidence)
```

## Limitations and next steps
- The WhatsApp webhook takes a simple JSON shape (`from`, `name`, `text`, base64 media). Connecting a real WhatsApp Business provider means mapping its payload to that shape.
- The queue runs in-process (concurrency 2, re-queued on restart). At higher volume it would move to BullMQ / `@nestjs/bullmq`.
- Uploads go to local disk (`UPLOAD_DIR`). In production that would be S3-compatible storage.
- Follow-up questions are shown for staff to send. Sending them automatically over WhatsApp would be the next integration.
- Sessions are 12-hour signed cookies with no server-side revocation; a production version would re-check the user on each request.
- The eval set is 36 hand-written cases. Real traffic should be sampled into it continuously; every bug becomes a case.

## How I built this with AI
I used Claude Code with the ECC (everything-claude-code) workflow:
- `CLAUDE.md` holds the non-negotiable rules, and `docs/REQUIREMENTS.md` breaks the brief into a checklist with IDs.
- `/ecc:plan` produced a plan per phase. `/ecc:tdd-workflow` drove database, tools and agent work test-first, with a scripted fake LLM for the agent loop.
- The **eval harness** was built before tuning the prompt, so every prompt change was measured (80.6% → 97.2% → 100%) rather than guessed.
- The ECC `security-reviewer` and `typescript-reviewer` agents reviewed the API, agent and UI. Their findings were fixed, each with a test where it made sense. Examples: a retry could duplicate drafts, sender names were not fenced from the prompt, login limits could be bypassed, and the message-status endpoint leaked across departments.
- Decisions are recorded as short ADRs in `docs/DECISIONS.md`.
