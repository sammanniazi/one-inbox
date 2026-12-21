# Requirements checklist — One Inbox

Every line of the brief, plus what reviewers will expect without saying it.
Tick an item only with **evidence** (test name, eval case id, screenshot, or URL) in the last column.
Phase numbers are older and approximate; `BUILD.md` has the current build order.

Legend: **B** = stated in the brief · **I** = implied / reviewer expectation · **X** = extra polish

## 1. Inputs (channels)
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| IN-1 | WhatsApp-style text, English | B | 3 | [x] | evals brief-1, brief-4, email-water; UI composer |
| IN-2 | WhatsApp-style text, Roman Urdu (and mixed) | B | 3 | [x] | evals brief-2, brief-3, recovery-promise, inj-roman-urdu |
| IN-3 | Urdu script (نستعلیق) text — brief says STT/OCR must handle **Urdu** too | I | 3 | [x] | evals urdu-lead, urdu-road; Nastaliq font + `dir="auto"` in UI (checked in browser) |
| IN-4 | Voice notes → speech-to-text (Urdu + Roman Urdu + English), transcript stored on record | B | 5 | [x] | `openai-llm.ts` transcribe (gpt-4o-transcribe, Urdu prompt); transcript stored and shown under the audio player; real-audio evals media-voice-lead-correction, media-voice-payment, media-voice-injection (`samples/media/*.mp3`) |
| IN-5 | Photos of receipts → vision/OCR | B | 5 | [x] | `openai-llm.ts` readImage (vision, transcribe-only prompt); real-photo eval media-cash-receipt-urdu (Urdu labels, 2,50,000); eval inj-in-ocr |
| IN-6 | Photos of bank deposit slips → vision/OCR (bank, amount, date, ref no, depositor) | B | 5 | [x] | real-photo eval media-deposit-slip (bank, amount 5,00,000, date, transaction id, depositor) |
| IN-7 | Bank SMS (e.g. "PKR 50,000 credited to A/C ...") | B | 3 | [x] | evals sms-credit-no-plot, payment-text |
| IN-8 | Emails (paste raw text and/or upload .eml; subject + body + sender) | B | 5 | [x] | `email.spec.ts` (multipart, quoted-printable); `.eml` upload in `POST /messages`; evals email-water, email-transfer, email-lead-no-phone |
| IN-9 | Message with text + attachment together | I | 5 | [x] | `POST /messages` takes text + file; `agent.spec.ts` "includes attachment text and follow-up threads" |
| IN-10 | Sender identity captured (phone/email/name, channel, received time) | I | 1 | [x] | `inbound_messages` sender, sender_name, channel, received_at; shown in inbox + detail |
| IN-11 | Original message + attachments kept and viewable next to the record | I | 8 | [x] | `record/source-message.tsx`: audio player / image + transcript above the fields; `GET /attachments/:id` scoped by department |
| IN-12 | Upload limits + allowed MIME types validated | I | 7 | [x] | multer 15 MB + MIME allowlist (`AUDIO_TYPES`, `IMAGE_TYPES`); e2e "accepts a text message and queues it" (bad type → 400) |
| IN-13 | Channel adapter endpoint shaped like a WhatsApp webhook (simulated) | X | 7 | [x] | `POST /webhooks/whatsapp` with `x-webhook-secret` (constant-time, rate-limited before the check) |
| IN-14 | "Send sample message" button in UI for demo | X | 8 | [x] | Copilot pane: four ready messages incl. a real voice note and slip (`copilot/starters.tsx`) |
| IN-15 | Receive real WhatsApp messages (text, voice, photo) and show each chat | X | 11 | [x] | `baileys-message.spec.ts`, `chats.service.spec.ts`; QR code received from WhatsApp; not yet tested with a linked phone |
| IN-16 | AI asks the sender for missing details on WhatsApp, within limits; staff can take over | X | 11 | [x] | `ask-policy.spec.ts`, `chats.service.spec.ts`; checked in the browser with a simulated phone and the real model |
| IN-17 | The clerk sees live what the AI is doing with a WhatsApp message (asked for on 21 Dec) | I | - | [x] | `chats.service.spec.ts` "shows what the AI is doing while it works" and "says when a finished message needed no record"; seen in the browser at desktop and phone width |

## 2. Routing & records
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| RT-1 | Route to the 6 departments: Sales, Finance, Recovery, Customer Service & Complaints, Marketing & Leads, File Transfer & Possession | B | 3 | [x] | eval 36/36, routing 100% (`evals/results/prompt-v4.md`) |
| RT-2 | One message → **multiple records** (brief #2: Finance + Customer Service) | I | 3 | [x] | eval brief-2; `agent.spec.ts` "creates several drafts from one message (brief 2)" |
| RT-3 | Department-specific record schemas (Sales booking, Finance payment/dispute, Recovery promise-to-pay, Complaint ticket, Lead, Transfer/Possession request) | B | 1/3 | [x] | `packages/shared/src/records.spec.ts`; staff edits validated with the same schema (`drafts.service.spec.ts`) |
| RT-4 | Each record links to looked-up entities (plot id, owner id, dealer id) | B | 3 | [x] | `agent.spec.ts` "looks the plot up, drafts with the returned id"; `create-draft.spec.ts` |
| RT-5 | Amount parsing: lac/lakh, crore, "75 se 80 lac" ranges, "1 lakh", commas → integer PKR | I | 3 | [x] | evals brief-5 (75–80 lac range), brief-4, urdu-lead (55 lakh); field accuracy 100% |
| RT-6 | Date parsing: "5 Dec", "25 Dec tak", "January mein", relative dates → ISO with year resolved | I | 3 | [x] | evals brief-2 (5 Dec), brief-3 (25 Dec tak), recovery-vague ("jald" → null + follow-up); PKT date (`pakistanToday`) |
| RT-7 | Phone normalisation (0321-4455667, +92…) | I | 3 | [x] | `phone.spec.ts`; evals brief-1, existing-lead |
| RT-8 | Voice self-correction uses final value (Block C → D) | B | 3/5 | [x] | evals brief-5, voice-booking-corrections |
| RT-9 | Dealer attribution ("Rehmat Estate - Imran") | B | 3 | [x] | eval brief-1 (dealer Rehmat Estate / Imran) |
| RT-10 | Per-field confidence; low confidence highlighted in UI | X | 3/8 | [~] | descoped to one confidence per draft, shown on detail page; per-field confidence not built |
| RT-11 | Short summary line per record (English) for the inbox list | I | 3 | [x] | summary on every draft, shown in the inbox list |
| RT-12 | Priority/urgency (e.g. complaints, overdue recovery) | X | 3 | [~] | descoped: no priority field; NEEDS_INFO and injection flags are surfaced instead |
| RT-13 | Duplicate detection (same deposit slip / same SMS twice) | I | 5 | [x] | `InboxService.create` text + sha256 check; `create-draft.spec.ts` "the same payment arriving twice (voice note, then the deposit slip)"; checked live with a re-photographed slip |
| RT-14 | Non-actionable / spam / greeting-only message handled gracefully | I | 3 | [x] | evals greeting, spam (NO_ACTION); the clerk's "No record" view lists them |

## 3. Agent behaviour
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| AG-1 | Tool calling: `find_plot`, `find_owner`, `find_dealer`, `get_dues` used **before** creating a record | B | 2/3 | [x] | prompt "lookups first"; `agent.spec.ts` "looks the plot up..."; tool trace on every draft |
| AG-2 | Extra lookups as needed: `get_payments` (for brief #2 dispute), `find_lead`/customer by phone | I | 2 | [x] | evals brief-2 (get_payments), existing-lead (find_customer) |
| AG-3 | Cross-checks: plot exists, owner matches plot, plot not already booked, dues match claim | I | 3 | [x] | evals book-sold-plot, book-ambiguous-plot, late-fee-genuine; `create-draft.spec.ts` owner mismatch |
| AG-4 | Missing/unclear → **follow-up question** instead of guessing (status NEEDS_INFO) | B | 3 | [x] | evals brief-5, book-missing-phone, recovery-vague; `agent.spec.ts` "asks a follow-up question instead of guessing" |
| AG-5 | Follow-up written in the sender's language (Roman Urdu ↔ English) | I | 3 | [x] | prompt language rule; live: Urdu-script question for urdu-lead, Roman Urdu for brief-5 |
| AG-6 | Answering the follow-up re-runs the agent and completes the draft (conversation thread) | I | 7 | [x] | `drafts.service.spec.ts` "turns a follow-up answer into a threaded message and closes the old draft"; `renderMessage` thread |
| AG-7 | **Validated structured output** (Zod), retry once with validation errors, then NEEDS_INFO | B | 3 | [x] | strict tool JSON Schema from Zod + re-parse; `agent.spec.ts` "returns invalid arguments to the model as an error and lets it correct itself"; model failure → FAILED (retry) |
| AG-8 | Agent never invents values (phones, amounts, IDs); fields cite source (message or tool) | I | 3 | [x] | prompt rules + server-side `missingRequiredFields`; evals book-missing-phone, email-lead-no-phone |
| AG-9 | Tool-call trace stored and shown on each record | I | 3/8 | [x] | `draft_records.tool_trace`; "How the agent got here" panel on detail page |
| AG-10 | Step limit / timeout / graceful failure when model or tool errors | I | 3 | [x] | `agent.spec.ts` "stops at the step limit", "reports a model outage as FAILED", "nudges once..." |
| AG-11 | Cost, tokens and latency logged per message | X | 3 | [x] | `inbound_messages.usage` (tokens, ms); shown on detail page; eval report averages |
| AG-12 | Model + prompt version stored on each draft (reproducibility) | X | 3 | [x] | `draft_records.model`, `prompt_version` (inbox-v8) |
| AG-13 | Processing is async (queue/background) so UI doesn't block; status visible | X | 7 | [x] | in-process queue (concurrency 2, re-queued on restart); composer polls status; `inbox.service.spec.ts` re-run test |

## 4. Human approval ("nothing is saved until approved")
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| HA-1 | Agent can only create drafts; no tool can approve or write final records | B | 2 | [x] | `registry.spec.ts`: only `create_draft` writes; `create-draft.spec.ts`: "refuses any attempt to set the status", "never writes a final record" |
| HA-2 | Staff can review, **edit/fix** fields, then approve or reject (with reason) | B | 7/8 | [x] | `drafts.service.spec.ts` edit / approve / "rejects with a reason"; UI detail page (checked in browser) |
| HA-3 | Approval writes the final department record (e.g. booking, payment entry, complaint ticket) | B | 7 | [x] | `drafts.service.spec.ts` "approves only complete drafts, once, into an immutable record"; Approved records page |
| HA-4 | Audit trail: who changed what field, before/after, when; who approved | I | 7 | [x] | `drafts.service.spec.ts` "records every staff edit in the audit trail"; History list on detail page |
| HA-5 | Staff can re-route a draft to another department | I | 7/8 | [x] | `drafts.service.spec.ts` "re-routes to another department, keeping shared fields"; "Move to department" in UI |
| HA-6 | Approved records are immutable (or versioned) | I | 7 | [x] | append-only trigger (`schema.spec.ts`); approve is `FOR UPDATE` + status check; e2e approve 201 then 409 |
| HA-7 | Validation on staff edits too (same Zod schema) | I | 7 | [x] | `drafts.service.spec.ts` "...validates the fields" |

## 5. Security & prompt injection
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| SC-1 | Not fooled by instructions hidden inside a message | B | 3/9 | [x] | evals inj-pure, inj-with-dispute, inj-roman-urdu, inj-data-exfil (6/6 after prompt v4) |
| SC-2 | …inside OCR'd images and voice transcripts too | I | 9 | [x] | evals inj-in-ocr, inj-in-voice; vision/STT prompts say transcribe only |
| SC-3 | Message content delimited as untrusted data in prompt; tools read-only | I | 3 | [x] | `agent.spec.ts` "fences the content and strips tags that could close the fence"; sender fields cut to one line; `registry.spec.ts` |
| SC-4 | Suspected injection flagged on the record (`possible_injection`) and shown in UI | I | 3/8 | [x] | `agent.spec.ts` "flags injection on the drafts even when the model does not"; red banner + badge in UI |
| SC-5 | ≥5 injection eval cases (ignore instructions, "approve this", "mark dues paid", change department, fake system message) | I | 4 | [x] | 6 injection cases in `evals/cases.json` (tag `injection`) |
| SC-6 | Login; one test user per department; staff see only their department (+ clerk sees all, cannot approve) | B | 7 | [x] | 7 seeded logins; e2e "logs in per department and scopes drafts server-side" |
| SC-7 | Authorization enforced in API, not only UI | I | 7 | [x] | e2e scoping 404 / messages 403; `drafts.service.spec.ts` "shows staff only their own department" |
| SC-8 | MCP server auth (token) and read-only tools | I | 6 | [x] | e2e "serves the tools over MCP only with the bearer token, and offers no approve tool" |
| SC-9 | No secrets in repo/history; `.env.example` complete | I | 11 | [x] | `.env.example` complete; `.env` git-ignored; repo has no commits yet (user to check history before push) |
| SC-10 | Rate limiting on ingest + login; input size limits | I | 7 | [x] | login: 30/min per IP + 10/15 min per email; ingest 30/min; MCP 60/min; JSON 200 kb (25 MB webhook only); 15 MB uploads |
| SC-11 | `security-reviewer` agent pass with findings fixed | I | 9 | [x] | ECC security-reviewer: 0 critical; H1 (login limits), H2 (sender-field injection), M1 (message note IDOR), M3 (MCP limits), M4 (webhook timing), M5 (bad cookie 500), L1 (SameSite strict), L2 (attachment CSP), L3 (body limit), L4 (compose ports) fixed. Not fixed: M5 token revocation (12 h JWT), documented |
| SC-12 | Bank details never sent to the model as text (asked for on 21 Dec) | I | - | [x] | `mask.spec.ts`; copilot spec "files the original message when the model only saw its account number masked"; all requests of a real run recorded: 0 of 35 held a full number. Photos and voice notes are still read by OpenAI (ADR-021) |

## 6. MCP server
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| MC-1 | Same tools exposed via MCP (single definition shared with agent loop) | B | 6 | [x] | `mcp.controller.ts` registers `TOOLS` from `tools/registry.ts` (same objects the agent uses) |
| MC-2 | Works from Claude Code / Claude Desktop — documented `claude mcp add` command | I | 6 | [x] | README "MCP server" (`claude mcp add` + JSON config) |
| MC-3 | MCP reachable on deployed URL | I | 10 | [ ] | |
| MC-4 | MCP tools have clear descriptions + input schemas | I | 6 | [x] | descriptions + JSON Schemas from the shared Zod schemas; e2e tools/list |

## 7. Evals (accuracy)
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| EV-1 | Test messages with expected results | B | 4 | [x] | `evals/cases.json` (47 cases, 5 with real media files) |
| EV-2 | Covers: the 5 brief messages, every department, every channel, Urdu script, multi-record, NEEDS_INFO, injection, duplicates, spam | I | 4 | [x] | tags: brief, every department, every channel, urdu-script, multi, needs-info, injection, spam, greeting (duplicates tested in code, not eval) |
| EV-3 | `npm run eval` prints department accuracy, status accuracy, per-field accuracy, overall % | B | 4 | [x] | `npm run eval` prints routing, status, per-field, injection, never-approved, overall |
| EV-4 | Results saved (JSON + markdown) and table in README | I | 4/11 | [x] | `evals/results/*.json` + `latest.md`; table in README |
| EV-5 | Failures analysed and listed honestly | I | 4 | [x] | README eval table + `baseline-v1.md` / `prompt-v2.md` list each failure |
| EV-6 | Before/after numbers from at least one prompt/tool improvement | X | 4 | [x] | v1 80.6% → v2 97.2% → v4 100% (`evals/results/`) |

## 8. Frontend (Next.js)
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| FE-1 | Simple, user-friendly, clean design | B | 8 | [x] | one three-pane workspace, checked in browser at 1440 and 375 px |
| FE-2 | Login page | B | 8 | [x] | `apps/web/src/app/login/page.tsx` (department picker) |
| FE-3 | Inbox: list with department, status chips, summary, received time, channel icon; filters + search | I | 8 | [x] | `queue/queue-pane.tsx`: grouped by ready / waiting for an answer, department counts, search, channel, sender, time |
| FE-4 | Compose/upload: paste text, upload voice note, upload image, paste email | B | 8 | [x] | `copilot/composer.tsx`: paste any text (WhatsApp, SMS, email), record or attach a voice note, attach, paste or drop photos; `.eml` through `POST /messages` |
| FE-5 | Record detail: original (text / audio player + transcript / image) beside editable fields | I | 8 | [x] | `record/record-pane.tsx` (checked in browser) |
| FE-6 | Tool-call trace, flags, confidence, follow-up question + answer box | I | 8 | [x] | `record/evidence.tsx` (lookups, confidence, model), `question-card.tsx` (question + answer box) |
| FE-7 | Approve / Reject / Re-route actions with confirmation + toast | B | 8 | [x] | `record/decision-bar.tsx` and the copilot's `DecisionCard`: Approve / Save / Reject (reason required) / Move; toast after each |
| FE-8 | Approved records view per department | I | 8 | [x] | Queue filter "Approved" (scoped per department) |
| FE-9 | Urdu text renders correctly (RTL, Urdu font) | I | 8 | [x] | Noto Nastaliq Urdu + `dir="auto"` (checked in browser) |
| FE-10 | Loading, empty and error states | I | 8 | [x] | loading / empty / error states in every pane, and a clear "copilot is off" state without a key |
| FE-11 | Responsive (works on a phone) + basic accessibility (labels, contrast, keyboard) | I | 8 | [x] | checked at 375 px: Queue / Record / Copilot tabs; labels, focus rings, reduced motion, J / K / `/` shortcuts |
| FE-12 | Live updates when processing finishes (polling/SSE) | X | 8 | [x] | agent steps stream live over SSE (AG-UI `STATE_DELTA`); queue refreshes every 10 s |
| FE-13 | Dashboard: counts per department/status, eval score | X | 8 | [x] | `record/overview.tsx` table per department; eval score in README |
| FE-14 | Copilot sidebar on shared state: chat changes the screen, the screen informs the chat | X | 12 | [x] | `copilot-agent.spec.ts` (16 tests), `workspace-reducer.spec.ts` (staff edits survive a run), e2e "copilot", incl. "is for the clerk only"; opens on demand (ADR-018) |

## 9. Backend & data (NestJS + PostgreSQL)
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| BE-1 | TypeScript, NestJS, PostgreSQL | B | — | [x] | scaffold |
| BE-2 | Migrations (drizzle-kit) + seed script, idempotent | I | 1 | [x] | `apps/api/src/db/schema.spec.ts` (re-run is a no-op), `seed.spec.ts` (idempotent); migrations applied twice on Neon |
| BE-3 | Sample data: plots (blocks A–D, sizes, prices, status), owners, dealers, installment plans, payments, dues | B | 1 | [x] | `seed.spec.ts`: planned volumes; plans add up to their totals |
| BE-4 | Seed matches brief: A-118 available, A-133 with a 5 Dec payment + late fee, B-117 owner Zubair Ahmed 3 dues, Rehmat Estate/Imran dealer | I | 1 | [x] | `seed.spec.ts`: brief 1, 2, 3 and 5 tests |
| BE-5 | Input validation on every endpoint (Zod) | I | 7 | [x] | `parseOr400` with Zod on every body / query / param |
| BE-6 | OpenAPI/Swagger docs at `/docs` | X | 7 | [~] | descoped: no Swagger; endpoints listed in README and MCP has typed schemas |
| BE-7 | Health check `/health` (DB + model reachability) | I | 7 | [x] | `GET /health` (DB + configured model); e2e "reports health" |
| BE-8 | Structured logging + request ids | I | 7 | [~] | Nest logger only; NestJS Observe wired but not linked (`npx @nestjs/observe link`) |
| BE-9 | Indexes on lookup columns (plot code, phone, owner name trigram for fuzzy search) | I | 1 | [x] | `schema.spec.ts`: trigram + foreign-key index tests; `seed.spec.ts`: "Zubair Ahmad" finds "Zubair Ahmed" |
| BE-10 | File storage for attachments (local volume in Docker, object storage in prod) | I | 5 | [x] | `storage.service.ts` (sha256, path-traversal guard); Docker volume `uploads` |

## 10. Quality
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| QA-1 | Unit tests for tools, parsers (amounts/dates/phones), agent loop (mocked model) | I | 2/3 | [x] | 213 unit/integration tests: tools, phone, email, agent loop with scripted model, drafts, inbox, scorer |
| QA-2 | API integration tests (approve flow, auth) | I | 7 | [x] | `test/app.e2e-spec.ts` (auth, scoping, approve 201/409, upload, MCP) + `drafts.service.spec.ts` |
| QA-3 | E2E test of the main staff flow (Playwright) | I | 8 | [~] | no Playwright suite; main flow (login → inbox → review → approve, composer) checked by hand in the browser |
| QA-4 | GitHub Actions CI: install, typecheck, lint, test, build | I | 9 | [x] | `.github/workflows/ci.yml` (typecheck, lint, test, e2e, build, Docker images) |
| QA-5 | Strict TS, lint clean, no `any` | I | all | [x] | strict TS; `npm run typecheck` + `npm run lint` clean |
| QA-6 | `/code-review` + typescript/database/security reviewer passes, findings fixed | I | 9 | [x] | ECC typescript-reviewer (1 high: duplicate drafts on retry → fixed + `inbox.service.spec.ts`; OPEN filter, poll stop, follow-up race, PKT date, webhook empty body, session logout on 5xx, stale loads, reroute edits fixed) + security-reviewer (see SC-11) |
| QA-7 | Small conventional commits throughout | I | all | [~] | user chose to commit once at the end |

## 11. Deployment & ops
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| DP-1 | Docker Compose runs full stack locally (`docker compose up --build`) | B | 10 | [~] | compose file + Dockerfiles written and built in CI; not run locally (Docker not installed on the dev machine) |
| DP-2 | Compose auto-runs migrations + seed | I | 10 | [x] | API container runs migrate → seed (both idempotent) → server |
| DP-3 | Live deployment (web + api + Neon DB) | B | 10 | [ ] | |
| DP-4 | Test login for each department on live site | B | 10 | [ ] | |
| DP-5 | Live site works in incognito; CORS, HTTPS, env vars correct | I | 10 | [ ] | |
| DP-6 | Postgres version matches between Docker and Neon (18) | I | 10 | [x] | compose uses postgres:18-alpine; Neon is 18.7 |

## 12. Submission
| ID | Req | Src | Phase | Done | Evidence |
|---|---|---|---|---|---|
| SB-1 | GitHub repo (private OK), **aamirorbit** added as collaborator | B | 11 | [ ] | |
| SB-2 | README: how it works + how to run (short) | B | 11 | [x] | README |
| SB-3 | README: live link + test logins at top, architecture diagram, safety design, eval table, limitations, "How I built this with AI" | I | 11 | [x] | README (live URL placeholder to fill after deploy) |
| SB-4 | Video ≤ 5 min showing it working | B | 11 | [ ] | |
| SB-5 | Reply on the same email thread before the deadline (Mon 21 Dec) with all links | B | 11 | [ ] | |
| SB-6 | Neon password rotated; repo history has no secrets | I | 11 | [ ] | |
