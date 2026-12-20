# Proposal

## Why

Readiness scores and auditor reports count "approved" evidence. Today the web client can create approved, automated-looking evidence without any server involvement:

- `runComplianceChecks` (web `src/services/checkEngine.ts`) falls back to a browser-side "local deterministic engine" whenever the edge function fails. `persistScanOutput` then inserts evidence with `status: 'approved'` and `source: 'github' | 'aws_snapshot'`, plus `check_results` rows.
- Settings → "AWS Snapshot" lets a user paste any JSON. The edge function refuses `aws_snapshot` (run-compliance-checks line 396), so this path *always* uses the browser fallback, and pasted JSON becomes approved evidence.
- The database only forces `pending` for `source = 'manual'` (0026 `evidence_insert_defaults`), so any signed-in user can insert `source = 'github'`, `status = 'approved'` evidence directly through the API.

An auditor who learns that one user can produce "automated" evidence from their own browser will discount every automated result we show.

## What Changes

- **Database (mobile, migration `0029_server_only_automated_evidence.sql`)**: when a signed-in user (not the service role) inserts evidence, the source must be `manual` and the status is forced to `pending`. Anything else is refused with a clear message.
- **Web**: remove the browser fallback and `persistScanOutput`. When the edge function is unavailable, the scan fails with an actionable error and writes nothing.
- **Web Settings**: the "paste AWS snapshot" option stays exactly as it looks today (the owner asked on 2026-12-19 for no UI changes). Submitting it now stores the JSON as a manual evidence file awaiting review, instead of evaluating it in the browser into approved evidence. Automated AWS scanning goes through the server-side read-only role connection (`aws-audit` edge function).
- The browser rule engine (`src/lib/checkEngine`) stays for unit tests and the simulator's "what-if" previews, which never persist anything.

## Capabilities

### New Capabilities
- `evidence-integrity`: who and what may create evidence, which statuses it may start with, and what happens when automated collection is unavailable

### Modified Capabilities
(none)

## Impact

- Repos: mobile (migration), web (checkEngine.ts, SettingsPage.tsx, tests).
- **Behaviour change (no UI change)**: a pasted AWS snapshot no longer produces pass/fail results. It becomes evidence for a reviewer to approve.
- Ships together with `fix-rls-tenant-isolation`, which removes client `check_results` inserts.
