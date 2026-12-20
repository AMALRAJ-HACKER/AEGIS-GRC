# Proposal

## Why

Several row-level security policies in the shared Supabase backend let a signed-in user read or write another organization's data, or forge passing compliance results. The checks below were verified against the mobile repo migrations on 2026-12-19. An auditor or enterprise buyer who finds any one of them would disqualify the product, and the product's whole pitch is that auditors can trust it.

Verified gaps:
- `check_results_insert_member` (0013): any member can insert `pass` results for their own org, which inflates readiness.
- `evidence_versions`, `evidence_control_links`, `task_comments`, `audit_findings` and `ai_messages` use `WITH CHECK (true)`. A user can insert rows under a parent (evidence, task, audit, conversation) that belongs to another organization.
- `profiles_read_org USING (true)`: every user can read every profile (email, name) on the platform.
- `frameworks` / `framework_controls`: the `super_admin` role of *any* workspace can write the shared global catalog, and `controls_admin_write` has `WITH CHECK (true)`. Custom frameworks go into the global catalog, where every tenant can see them.
- SECURITY DEFINER helpers (`is_org_member`, `is_org_admin`, and others) have no `search_path`, which leaves them open to search-path hijacking.

## What Changes

- New migration `0028_tenant_isolation.sql` in the **mobile** repo (the database source of truth):
  - Drop the client insert policy on `check_results`. Results are written only by the service role (edge functions).
  - Replace each `WITH CHECK (true)` with the same parent-org condition the `USING` clause already has.
  - Limit profile reads to yourself plus people who share an active organization with you.
  - Add `frameworks.owner_organization_id`. A null value means the global catalog: anyone signed in can read it, only the service role can write it. A non-null value means a custom framework, which only that org can read and only its admins can write. `framework_controls` follows its framework.
  - Pin `search_path` on every SECURITY DEFINER function in `public`.
  - Make evidence deletion admin-only and log it in `activity_logs`. This correctly re-does the intent of the web-only migration `0010`, which used column names that don't exist.
- **web + mobile** `createFramework` / `cloneFramework` set `owner_organization_id`.
- A SQL regression test script (`supabase/tests/tenant_isolation.sql`) that proves each gap is closed. It is run against a local or branch database, never against production.

## Capabilities

### New Capabilities
- `tenant-isolation`: which data a signed-in user can read and write across organizations, the shared framework catalog and compliance results

### Modified Capabilities
(none: no main specs exist yet)

## Impact

- Repos: mobile (migration, SQL tests, api.ts), web (api.ts).
- **BREAKING (security)**: any client that inserted `check_results` directly will fail. The web browser fallback does this and is removed in `remove-browser-evidence-writes`, which must ship together with this change.
- Custom frameworks that already exist in the global catalog (`is_demo = false` rows created by tenants) need an owner backfilled. The migration infers the owner from `compliance_assessments`. Any framework it cannot infer stays global, and the migration reports it.
