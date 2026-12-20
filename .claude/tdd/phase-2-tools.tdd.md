# TDD evidence: Part 2 lookup tools and create_draft

Source plan: approved in conversation. No checkpoint commits: CLAUDE.md says not to commit unless asked.

| Target | RED | GREEN |
|---|---|---|
| `normalizePhone`, `CreateDraftInput` | 26 failed: not exported | 57 shared tests passed |
| Tool context and registry | 11 failed: old `run(db)` signature, tools not registered | passed |
| People, money and draft tools | 3 suites failed: modules missing | passed, after raising the name threshold from 0.40 to 0.45 ("Ahmed Raza" matched "Asif Raza") |
| Code review fixes (name check, Urdu digits and names, late fee count, text limits, `TRUNCATE`) | 5 shared and 14 api tests failed | passed, after correcting one older test that linked the wrong owner to a name |

Final run: shared 62 passed, api 116 passed, e2e 1 passed; typecheck, lint, api and web builds clean; `drizzle-kit generate` reports no schema changes.

## Guarantees
| Guarantee | Test |
|---|---|
| Lookups never fall back to a weaker key, never pick between several matches, never return a full phone number | `apps/api/src/tools/find-people.spec.ts` |
| Dues and payments match the brief (B-117: 3 due; A-133: late fee only, paid before the due date) | `apps/api/src/tools/money.spec.ts` |
| All five brief messages can be drafted; brief 5 becomes NEEDS_INFO | `apps/api/src/tools/create-draft.spec.ts` |
| The model cannot set a status or message id; unknown or mismatched ids store nothing; no final record is written | `apps/api/src/tools/create-draft.spec.ts` |
| Only `create_draft` writes; every nested input schema is strict, with no `oneOf` | `apps/api/src/tools/registry.spec.ts` |

## Coverage and gaps
- `src/tools`: 100% of lines and branches.
- The input schemas have not been sent to OpenAI yet; that happens in part 3.
- Queries ran on PGlite, not on Neon. Migration `0003_append_only_truncate` has not been applied to Neon.
