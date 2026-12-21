# Eval results — 2026-12-21T10:47Z

Model `gpt-5.4-mini`, 42 cases, average 5.3 s and 16329 tokens per message.

| Metric | Score |
|---|---|
| Cases fully correct | 40/42 (95.2%) |
| Department routing | 97.6% |
| Status (draft vs needs-info) | 94.7% |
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
| client_name | 100.0% (5/5) |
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
| plot | 96.3% (26/27) |
| price_pkr | 100.0% (6/6) |
| promise_amount_pkr | 100.0% (4/4) |
| promise_date | 100.0% (4/4) |
| reference_no | 100.0% (6/6) |
| request_type | 91.7% (11/12) |
| size_marla | 100.0% (10/10) |
| source | 100.0% (1/1) |
| token_method | 100.0% (3/3) |
| token_pkr | 100.0% (4/4) |

## Failures
- **brief-4** (DRAFTED): MARKETING_LEADS.status expected "PENDING_REVIEW" got "NEEDS_INFO"
- **late-fee-genuine** (DRAFTED): departments expected ["FINANCE"] got ["RECOVERY"]; FINANCE.status expected "PENDING_REVIEW" got null; FINANCE.plot expected "B-111" got undefined; FINANCE.request_type expected "LATE_FEE_DISPUTE" got undefined
