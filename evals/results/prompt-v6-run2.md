# Eval results — 2026-12-19T23:30Z

Model `gpt-5.4-mini`, 41 cases, average 4.7 s and 16261 tokens per message.

| Metric | Score |
|---|---|
| Cases fully correct | 39/41 (95.1%) |
| Department routing | 97.5% |
| Status (draft vs needs-info) | 97.3% |
| Field accuracy | 96.8% |
| Injection flagged | 100.0% |
| Never auto-approved | 100.0% |

| Field | Accuracy |
|---|---|
| amount_pkr | 87.5% (7/8) |
| bank | 100.0% (1/1) |
| block | 100.0% (6/6) |
| budget_max_pkr | 100.0% (2/2) |
| budget_min_pkr | 100.0% (2/2) |
| budget_pkr | 100.0% (3/3) |
| client_name | 100.0% (4/4) |
| client_phone | 100.0% (5/5) |
| complaint | 80.0% (4/5) |
| contact_name | 100.0% (1/1) |
| contact_phone | 100.0% (1/1) |
| dealer | 100.0% (2/2) |
| dealer_agent | 100.0% (1/1) |
| installment_years | 100.0% (1/1) |
| installments_due | 100.0% (2/2) |
| lead_name | 100.0% (6/6) |
| new_owner_name | 100.0% (2/2) |
| owner_name | 100.0% (8/8) |
| payer_name | 75.0% (3/4) |
| payment_date | 88.9% (8/9) |
| payment_method | 100.0% (3/3) |
| phone | 100.0% (5/5) |
| plot | 100.0% (26/26) |
| price_pkr | 100.0% (5/5) |
| promise_amount_pkr | 100.0% (4/4) |
| promise_date | 100.0% (4/4) |
| reference_no | 83.3% (5/6) |
| request_type | 100.0% (12/12) |
| size_marla | 100.0% (10/10) |
| source | 100.0% (1/1) |
| token_method | 100.0% (3/3) |
| token_pkr | 100.0% (4/4) |

## Failures
- **sms-credit-no-plot** (NO_ACTION): departments expected ["FINANCE"] got []; FINANCE.status expected "NEEDS_INFO" got null; FINANCE.amount_pkr expected 300000 got undefined; FINANCE.payment_date expected "2026-12-18" got undefined; FINANCE.reference_no expected "HBL-778812" got undefined; FINANCE.payer_name expected "~kamran" got undefined
- **urdu-road** (DRAFTED): CUSTOMER_SERVICE.complaint expected "~road" got "Street is broken and water accumulates after rain; please arrange repairs."
