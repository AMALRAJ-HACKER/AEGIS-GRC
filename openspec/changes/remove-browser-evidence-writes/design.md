# Design

## Context

See proposal.md. The web check engine tries the `run-compliance-checks` edge function first. On any error it runs `runChecks()` in the browser and calls `persistScanOutput()`. The mobile app never had this fallback. Its checks only run server-side.

## Goals / Non-Goals

**Goals:** make the database the enforcer, so that a client bug or a malicious client cannot bypass it; remove the dead or unsafe UI.

**Non-Goals:** building AWS role onboarding (exists in `aws-audit` / 0016); changing review rules (0026).

## Decisions

1. **Enforce in the insert trigger, not only in RLS.** Extend `evidence_insert_defaults()`. When `auth.uid()` is not null (a signed-in client; the service role has no uid) and `source <> 'manual'`, raise `check_violation`. Otherwise force `pending`. One exception: `approve_policy_version()` (0027) runs as the signed-in approver and inserts `source = 'policy'` evidence after enforcing its own segregation-of-duties rules. It already sets the transaction-local flag `aegis.policy_rpc = on`, and the trigger allows `source = 'policy'` only while that flag is set. Clients cannot set it, because PostgREST exposes only the `public` schema and each request is its own transaction. RLS `WITH CHECK` cannot rewrite values, and the trigger already exists. *Alternative:* RLS `with check (source = 'manual' and status = 'pending')`. Rejected because it makes clients fail where a silent downgrade is friendlier for manual uploads.
2. **Delete the fallback rather than hide it behind a flag.** A flag invites someone to turn it back on for a demo. The pure evaluator stays in `src/lib/checkEngine` for tests and the simulator.
3. **Error message.** The error says: "Automated checks run on the AEGIS server and it could not be reached (<reason>). Nothing was recorded. Try again, or check the connection in Settings." Secrets are redacted with the existing `redactGitHubSecrets`.

## Risks / Trade-offs

- [Demo environments without deployed edge functions lose scan results] → This is intended: demos must show real behaviour. Deploy `run-compliance-checks` to the demo project.
- [Existing approved browser-made evidence stays in databases] → A follow-up query lists evidence where `source <> 'manual'` and the activity log actor is a user. The owner decides whether to mark it superseded. No automatic data change.

## Migration Plan

`0029_server_only_automated_evidence.sql` uses `create or replace function` and is re-runnable. Rollback: re-create the 0026 version of the function (kept in `supabase/rollbacks/0029_down.sql`).
