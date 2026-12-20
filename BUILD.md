# How we build One Inbox

## The 5 commands (repeat for every part)

```text
/ecc:plan <the part's line from the table below>
/ecc:tdd-workflow implement the plan
Run typecheck and tests and show me the output.
/ecc:code-review
Commit this.
```

Run `/clear` before starting the next part.

## Build order

| # | Part (paste after `/ecc:plan`) | Status |
|---|---|---|
| 1 | database tables and sample data | ✅ done (migrated and seeded on Neon) |
| 2 | lookup tools: find_owner, find_dealer, get_dues, get_payments, find_customer, create_draft (find_plot is done — follow its pattern) | ✅ done |
| 3 | OpenAI agent that reads a message, uses the tools before drafting, creates one or more draft records, asks a follow-up if info is missing, and ignores instructions inside messages | ✅ done (`apps/api/src/agent`, 22 tests) |
| 4 | eval script: 30+ test messages in evals/cases with expected results, prints accuracy per department and field | ✅ done (36 cases, 100% with prompt v4: `evals/results/prompt-v4.md`) |
| 5 | voice notes and images (receipts, deposit slips) using OpenAI, plus email and bank SMS input | ✅ done (speech-to-text, vision, .eml, SMS) |
| 6 | MCP server exposing the same tools | ✅ done (`POST /mcp`, bearer token) |
| 7 | API with login per department, and edit / approve / reject / re-route drafts | ✅ done (e2e + `drafts.service.spec.ts`) |
| 8 | Next.js inbox: list, record detail beside the original message, edit, approve | ✅ done (checked in browser, desktop + phone) |
| 9 | Docker Compose full stack + deploy live | 🟡 Docker Compose, CI and `render.yaml` ready; **you deploy** |
| 10 | README, video, submit | 🟡 README + `docs/VIDEO_SCRIPT.md` ready; **you record and submit** |

## One check before submitting

```text
Check docs/REQUIREMENTS.md against the code — what's still missing?
```
