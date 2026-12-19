# Tasks

## 1. Web

- [ ] 1.1 Limit vitest `include` to `src/**/*.test.{ts,tsx}` and set `npm test` to `vitest run`. Verify that `npm test` exits 0 with 84 passing tests and no selenium files
- [ ] 1.2 Add `scripts/audit-gate.mjs`, `audit-allowlist.json` and `npm run audit:gate`. Verify the current result locally and triage any findings into the allowlist with reasons
- [ ] 1.3 Update `.github/workflows/ci.yml`: blocking audit gate, schema drift step, real-results summary with `if: always()`. Verify the YAML parses (`node -e` with a YAML check, or review)

## 2. Mobile

- [ ] 2.1 Add `.github/workflows/ci.yml` running `npm ci`, `npm run typecheck` and `npm test`. Verify that both commands pass locally

## Workflow follow-up

- Push branches and watch the first CI run (needs push access)
- `openspec archive make-ci-honest`
