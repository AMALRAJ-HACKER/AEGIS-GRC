# Design

## Context

Web: `.github/workflows/ci.yml` (typecheck → lint, unit tests, audit → build → summary). Mobile: no CI. Its `npm test` compiles the tests with `tsc` and runs `node --test`.

## Goals / Non-Goals

**Goals:** honest gates with minimal churn.

**Non-Goals:** fixing the 803 lint warnings; running selenium/appium/k6 on every PR (they have their own workflows).

## Decisions

1. **Audit allowlist as JSON** (`audit-allowlist.json`: `{ id, reason, expires }`). A small Node script (`scripts/audit-gate.mjs`) reads `npm audit --json`, drops accepted unexpired advisories and exits non-zero on the rest. *Alternative:* `better-npm-audit`. Rejected to avoid a new dependency.
2. **Summary built from `needs.*.result`.** The summary job runs `if: always()` so it also reports failures.
3. **Lint errors block, warnings don't.** `eslint` already exits non-zero only on errors.

4. **Findings at implementation (2026-12-19).** `npm audit fix` (non-breaking) cleared the cross-spawn, typescript-eslint, minimatch and semver advisories. The rest need major upgrades (react-router-dom 7, vite 8, vitest 5). They were triaged into the allowlist, expiring 2027-01-31. The dev server was set to `host: true` (network-exposed) while vite has a critical dev-server RCE advisory. It now binds localhost unless `VITE_DEV_HOST` is set. **Update 2026-12-20:** upgraded to vite 8.4, @vitejs/plugin-react 6.3 and vitest 5.1, which fixes the vite and vitest/tinypool advisories. Those allowlist entries were removed and the dev server is back on `host: true`. Only the react-router entry remains.

## Risks / Trade-offs

- [An existing high advisory turns CI red immediately] → Run the gate locally first and add any real, triaged advisories to the allowlist with a 30-day expiry.
