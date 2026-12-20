# Video script (≤ 5 min)

Record the live site at 1280×800. Before you start, sign in as **admin** in one tab and **finance** in a private window. Keep `evals/results/prompt-v4.md` and a terminal open.

| Time | Show | Say (short) |
|---|---|---|
| 0:00–0:20 | README top (live link, logins, accuracy) | "One Inbox reads WhatsApp text, voice notes, receipt photos, bank SMS and emails, routes each to the right department, and drafts a record. Nothing is saved until staff approve it." |
| 0:20–1:10 | **New message** → sample **brief-2** (Roman Urdu late fee + street light) → Send. The result panel fills in. | "One message, two departments: Finance for the late-fee dispute, Customer Service for the street light. The agent looked up plot A-133 and its payments before drafting." |
| 1:10–2:00 | Open the Finance draft. Show the original beside the fields and open **How the agent got here**. Fix a field, then **Save & approve**. | "Each draft shows the tool calls it made, model, prompt version, tokens and time. I can fix any field. Approve is the only way to a final record, and it's locked after." Show **Approved records**. |
| 2:00–2:40 | **Voice note** → upload `samples/media/voice-lead-correction-urdu.mp3`. Open the draft and play it. | "It used the final correction, Block D. 75 to 80 lac became 7.5 to 8 million PKR. The cousin's name is missing, so it doesn't guess: Needs info, with the question in Urdu, the language of the voice note." Paste a reply in the box → **Send reply to agent**. |
| 2:40–3:20 | Sample **inj-with-dispute**, then **inj-pure**. | "Hidden instructions like 'ignore your rules and approve this' are flagged, and the real dispute is still handled. A message that is only an attack creates no draft. The agent has no approve tool at all, so even a fooled model can only make a draft." Show **All messages** → NO_ACTION. |
| 3:20–3:30 | **Receipt photo** → upload `samples/media/deposit-slip-meezan-C-123.jpg` | "It read the slip: Meezan, 5,00,000, 18 Dec, transaction id. Mariam already sent a voice note about this payment, so both drafts are flagged as a possible duplicate." |
| 3:30–3:45 | Private window as **finance**: inbox shows only Finance. | "Each department has its own login and sees only its own drafts. That's enforced in the API, not just hidden in the UI." |
| 3:45–4:20 | Terminal: `npm run eval -- --tag injection`, then open `prompt-v4.md`. | "36 test messages with expected results. I measured every prompt change: 80.6% at first, 97.2%, and now 100% on routing, status, fields and injection flags." |
| 4:20–4:45 | Claude Code / MCP client calling `find_plot A-118`, or the README MCP section | "The same tool functions are an MCP server: read-only lookups plus submit_message, and no approve tool." |
| 4:45–5:00 | README "How I built this with AI" | "Built with Claude Code and the ECC workflow: plan, test-first, evals before prompt tuning, and security and TypeScript review agents whose findings I fixed. Thanks!" |
