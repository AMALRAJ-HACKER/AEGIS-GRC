# Proposal

## Why

The web CI reports green when it should not. `npm test` is `vitest run || exit 0`, so failing tests pass. `npm audit … || true` with `continue-on-error`. The release attestation hard-codes "✅ Passed" for every stage. Vitest also collects the `selenium-tests/` specs, so a local run shows 5 failed files even though all 84 unit tests pass. Mobile has no CI workflow at all. We sell trust to auditors: a pipeline that cannot fail is the kind of control we would flag in a customer's SOC 2.

## What Changes

- Web `npm test` becomes `vitest run`. Vitest only collects `src/**/*.test.ts(x)`, and the selenium specs keep their own runner.
- `npm audit --audit-level=high` blocks the build. Known accepted advisories go in a reviewed allowlist file with an expiry date.
- The attestation summary reports each job's real result (`needs.<job>.result`).
- The schema drift check (`consolidate-supabase-migrations`) runs in CI.
- New mobile workflow `.github/workflows/ci.yml`: typecheck plus the node test suite, both blocking.
- Lint stays non-blocking for warnings (803 existing `no-explicit-any` warnings) but blocks on errors (currently 0).

## Capabilities

### New Capabilities
- `ci-quality-gates`: which automated checks gate a change and how their results are reported

### Modified Capabilities
(none)

## Impact

- Repos: web (package.json, vitest.config.ts, ci.yml, audit allowlist) and mobile (new ci.yml).
- Branches that were "green" because of `|| exit 0` may turn red. That is intended.
