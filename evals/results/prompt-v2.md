# Eval results — 2026-12-19T21:18Z

Model `gpt-5.4-mini`, 36 cases, average 5.2 s and 16203 tokens per message.

| Metric | Score |
|---|---|
| Cases fully correct | 35/36 (97.2%) |
| Department routing | 100.0% |
| Status (draft vs needs-info) | 100.0% |
| Field accuracy | 99.3% |
| Injection flagged | 100.0% |
| Never auto-approved | 100.0% |

| Field | Accuracy |
|---|---|
| amount_pkr | 100.0% (5/5) |
| block | 100.0% (5/5) |
| budget_max_pkr | 100.0% (1/1) |
| budget_min_pkr | 100.0% (1/1) |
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
| lead_name | 100.0% (5/5) |
| new_owner_name | 100.0% (2/2) |
| owner_name | 100.0% (8/8) |
| payer_name | 100.0% (2/2) |
| payment_date | 100.0% (7/7) |
| payment_method | 100.0% (3/3) |
| phone | 100.0% (5/5) |
| plot | 100.0% (23/23) |
| price_pkr | 100.0% (5/5) |
| promise_amount_pkr | 100.0% (4/4) |
| promise_date | 75.0% (3/4) |
| reference_no | 100.0% (5/5) |
| request_type | 100.0% (12/12) |
| size_marla | 100.0% (9/9) |
| source | 100.0% (1/1) |
| token_method | 100.0% (3/3) |
| token_pkr | 100.0% (4/4) |

## Failures
- **recovery-vague** (DRAFTED): RECOVERY.promise_date expected null got "2026-12-25"
