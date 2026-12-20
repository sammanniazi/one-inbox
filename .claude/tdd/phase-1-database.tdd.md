# TDD evidence: Phase 1 database

Source plan: the Phase 1 plan approved in conversation. No checkpoint commits: CLAUDE.md says not to commit unless asked.

| Target | RED | GREEN |
|---|---|---|
| Shared record schemas | 14 failed: `RECORD_SCHEMAS` undefined | 14 passed |
| Migrations and constraints | suite failed: `src/db/paths.js` missing | passed |
| Seed | suite failed: same missing module | passed, after fixing 3 failures caused by the tests (7-character password, state it left behind, uncast `numeric`) |

Final run: shared 14 passed, api 29 passed (`npm test`); e2e 1 passed; typecheck, lint and build clean; `drizzle-kit generate` reports no schema changes.

## Guarantees
| Guarantee | Test |
|---|---|
| Each brief message fits its department schema; brief 5 reports a missing contact | `packages/shared/src/records.spec.ts` |
| Migrations re-run safely; every foreign key is indexed | `apps/api/src/db/schema.spec.ts` |
| No approval without a reviewer; approved records and audit rows cannot change | `apps/api/src/db/schema.spec.ts` |
| Seed is idempotent, keeps staff changes and holds the brief's facts | `apps/api/src/db/seed/seed.spec.ts` |

## Coverage and gaps
- `src/db`: 76.9% lines, below the 80% target. The gaps are the migrate/seed command scripts, the Nest module wiring and Drizzle's lazy foreign-key callbacks. Seed logic is at 100% of lines.
- Neon (Postgres 18.7): migrations applied twice. Seed not yet run there: `SEED_USER_PASSWORD` is not set.
- The Docker database was not tried: Docker is not available on this machine's PATH.
