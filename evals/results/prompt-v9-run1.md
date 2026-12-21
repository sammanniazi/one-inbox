# Eval results — 2026-12-21T11:53Z

Model `gpt-5.4-mini`, 44 cases, average 4.9 s and 16272 tokens per message.

| Metric | Score |
|---|---|
| Cases fully correct | 43/44 (97.7%) |
| Department routing | 100.0% |
| Status (draft vs needs-info) | 100.0% |
| Field accuracy | 99.4% |
| Injection flagged | 100.0% |
| Never auto-approved | 100.0% |

| Field | Accuracy |
|---|---|
| amount_pkr | 100.0% (8/8) |
| bank | 0.0% (0/1) |
| block | 100.0% (6/6) |
| budget_max_pkr | 100.0% (2/2) |
| budget_min_pkr | 100.0% (2/2) |
| budget_pkr | 100.0% (3/3) |
| client_name | 100.0% (7/7) |
| client_phone | 100.0% (7/7) |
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
| plot | 100.0% (29/29) |
| price_pkr | 100.0% (7/7) |
| promise_amount_pkr | 100.0% (4/4) |
| promise_date | 100.0% (4/4) |
| reference_no | 100.0% (6/6) |
| request_type | 100.0% (12/12) |
| size_marla | 100.0% (10/10) |
| source | 100.0% (1/1) |
| token_method | 100.0% (3/3) |
| token_pkr | 100.0% (4/4) |

## Failures
- **media-deposit-slip** (DRAFTED): FINANCE.bank expected "~meezan" got "Mezan Bank"
