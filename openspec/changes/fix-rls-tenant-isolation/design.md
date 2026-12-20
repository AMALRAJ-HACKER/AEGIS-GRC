# Design

## Context

Policies come from mobile repo migrations 0002 (base RLS), 0013 (check engine) and 0023/0026 (helpers, evidence review). Membership helpers `is_org_member(org)` and `is_org_admin(org)` are SECURITY DEFINER SQL functions defined in 0002 with no `search_path`. The web-only migration `0010_security_rls_hardening.sql` was never part of the mobile chain. Its evidence-delete audit trigger inserts into `activity_logs(entity_type, entity_id, details)`, columns that don't exist (the real ones are `resource_type, resource_id, metadata`). If that migration was ever applied to a database, every evidence delete there fails.

## Goals / Non-Goals

**Goals:** close every verified gap in one re-runnable migration; keep both clients working; prove the result with SQL tests that run in a transaction and roll back.

**Non-Goals:** redesigning roles; per-role write restrictions on risks or tasks (Phase 1); storage bucket policy rewrite (already scoped by org folder).

## Decisions

1. **Server-only `check_results`.** Drop the insert policy rather than tightening it. Readiness must not depend on anything a client can assert. Edge functions use the service role, which bypasses RLS, so they keep working. *Alternative:* allow inserts only with `result in ('fail','unknown')`. Rejected: it is still forgeable noise, and nothing legitimate needs it.
2. **Parent-org check for child tables.** Reuse the exact `USING` predicate as `WITH CHECK`, for each of the five tables. This is the smallest change that holds, with no schema change.
3. **Profiles via a `shares_org_with(uuid)` helper.** SECURITY DEFINER with `search_path = public, pg_temp`, so the policy does not recurse through `organization_memberships` RLS.
4. **Catalog ownership by column, not by role.** Add `frameworks.owner_organization_id uuid null references organizations on delete cascade`. Global rows (null) have read-all and no client write policy. Owned rows are readable by members and writable by admins. Controls are checked through their framework. *Alternative:* a platform-staff role table. Deferred: no staff UI exists yet, and the service role covers catalog seeding through migrations.
5. **Backfill custom frameworks.** Rows with `is_demo = false` and a null owner, where exactly one organization has `compliance_assessments` on the framework's controls, get that organization as owner. Ambiguous rows stay global, and the migration lists them with `raise notice` for manual review.
6. **Generic `search_path` pinning.** A `DO` block loops over `pg_proc` where `prosecdef` is true in `public` with no `search_path` in `proconfig`, and runs `ALTER FUNCTION … SET search_path = public, pg_temp`. This covers functions added by older migrations without listing them by hand, and it is re-runnable.
7. **Activity log integrity.** The insert policy additionally requires `actor_id = auth.uid()`, so a member cannot write log entries in someone else's name. Update and delete already have no policy, so they are denied.
8. **Evidence delete.** Replace `evidence_delete_manual_member` with an admin-only policy that keeps the manual-only condition, and add an AFTER DELETE trigger that writes `evidence_deleted` using the correct columns.

## Risks / Trade-offs

- [Clients creating custom frameworks break until they send `owner_organization_id`] → Ship the web and mobile api.ts changes together with the migration. An insert without an owner is refused, and the error message tells the admin to update the app.
- [A legitimate flow inserted into `check_results` from a client] → Only `src/services/checkEngine.ts` (web) does this, and `remove-browser-evidence-writes` removes it.
- [The profiles policy hides people a feature expected to see (invitations)] → Invitations look people up by email through server code. Verify the invite flow in the SQL test.

## Migration Plan

- File: `aegis-grc-opencode/supabase/migrations/0028_tenant_isolation.sql`. Idempotent (`drop policy if exists`, `add column if not exists`, `create or replace`).
- Test on a local or branch database: `psql -f supabase/tests/tenant_isolation.sql`. It runs in a transaction and rolls back.
- Apply to the live project only after the owner says yes.
- Rollback: `supabase/rollbacks/0028_tenant_isolation_down.sql` restores the previous policies. It re-opens the holes, so use it only to unblock an outage.
