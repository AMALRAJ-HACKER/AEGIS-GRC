# Tasks

## 1. Web

- [x] 1.1 Limit vitest `include` to `src/**/*.test.{ts,tsx}` and set `npm test` to `vitest run`. Verify that `npm test` exits 0 with 84 passing tests and no selenium files
- [x] 1.2 Add `scripts/audit-gate.mjs`, `audit-allowlist.json` and `npm run audit:gate`. Verify the current result locally and triage any findings into the allowlist with reasons
- [x] 1.3 Update `.github/workflows/ci.yml`: blocking audit gate, schema drift step, real-results summary with `if: always()`. Verify the YAML parses (`node -e` with a YAML check, or review)
- [x] 1.4 Bind the vite dev server to localhost by default (open RCE advisory) and verify that the selenium runner still passes `--host 127.0.0.1`
- [ ] 1.5 Upgrade react-router-dom 7, vite 8 and vitest 5 before the allowlist expires on 2027-01-31

## 2. Mobile

- [x] 2.1 Add `.github/workflows/ci.yml` running `npm ci`, `npm run typecheck` and `npm test`. Verify that both commands pass locally

## Workflow follow-up

- Push branches and watch the first CI run (needs push access)
- `openspec archive make-ci-honest`
