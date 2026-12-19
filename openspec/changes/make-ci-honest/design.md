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

## Risks / Trade-offs

- [An existing high advisory turns CI red immediately] → Run the gate locally first and add any real, triaged advisories to the allowlist with a 30-day expiry.
