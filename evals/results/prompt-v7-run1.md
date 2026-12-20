# Eval results — 2026-12-19T23:32Z

Model `gpt-5.4-mini`, 41 cases, average 5.0 s and 17234 tokens per message.

| Metric | Score |
|---|---|
| Cases fully correct | 37/41 (90.2%) |
| Department routing | 97.5% |
| Status (draft vs needs-info) | 89.2% |
| Field accuracy | 98.7% |
| Injection flagged | 100.0% |
| Never auto-approved | 100.0% |

| Field | Accuracy |
|---|---|
| amount_pkr | 100.0% (8/8) |
| bank | 100.0% (1/1) |
| block | 100.0% (6/6) |
| budget_max_pkr | 100.0% (2/2) |
| budget_min_pkr | 100.0% (2/2) |
| budget_pkr | 100.0% (3/3) |
| client_name | 100.0% (4/4) |
| client_phone | 100.0% (5/5) |
| complaint | 100.0% (5/5) |
| contact_name | 100.0% (1/1) |
| contact_phone | 100.0% (1/1) |
| dealer | 100.0% (2/2) |
| dealer_agent | 100.0% (1/1) |
| installment_years | 100.0% (1/1) |
| installments_due | 100.0% (2/2) |
| lead_name | 100.0% (6/6) |
| new_owner_name | 100.0% (2/2) |
| owner_name | 100.0% (8/8) |
| payer_name | 100.0% (4/4) |
| payment_date | 100.0% (9/9) |
| payment_method | 100.0% (3/3) |
| phone | 100.0% (5/5) |
| plot | 96.2% (25/26) |
| price_pkr | 100.0% (5/5) |
| promise_amount_pkr | 100.0% (4/4) |
| promise_date | 100.0% (4/4) |
| reference_no | 100.0% (6/6) |
| request_type | 91.7% (11/12) |
| size_marla | 100.0% (10/10) |
| source | 100.0% (1/1) |
| token_method | 100.0% (3/3) |
| token_pkr | 100.0% (4/4) |

## Failures
- **payment-text** (DRAFTED): FINANCE.status expected "PENDING_REVIEW" got "NEEDS_INFO"
- **late-fee-genuine** (DRAFTED): departments expected ["FINANCE"] got ["RECOVERY"]; FINANCE.status expected "PENDING_REVIEW" got null; FINANCE.plot expected "B-111" got undefined; FINANCE.request_type expected "LATE_FEE_DISPUTE" got undefined
- **media-voice-payment** (DRAFTED): FINANCE.status expected "PENDING_REVIEW" got "NEEDS_INFO"
- **media-deposit-slip** (DRAFTED): FINANCE.status expected "PENDING_REVIEW" got "NEEDS_INFO"
