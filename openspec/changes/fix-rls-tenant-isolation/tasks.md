# Tasks

## 1. Migration (mobile repo)

- [ ] 1.1 Write `supabase/migrations/0028_tenant_isolation.sql`: child-table WITH CHECKs, profiles via `shares_org_with`, drop `check_results` client insert, activity log actor check. Verify it parses with `psql --set ON_ERROR_STOP=1` against a local Postgres that has the earlier migrations applied (or with a syntax check where no database is available)
- [ ] 1.2 Add `frameworks.owner_organization_id`, catalog/custom policies for `frameworks` and `framework_controls`, and the backfill with notices. Verify with tests 2.1
- [ ] 1.3 Add admin-only evidence delete and the `evidence_deleted` audit trigger with correct columns. Verify with tests 2.1
- [ ] 1.4 Add the `DO` block that pins `search_path` on SECURITY DEFINER functions. Verify with the catalog query in the test script
- [ ] 1.5 Write `supabase/rollbacks/0028_tenant_isolation_down.sql`

## 2. Tests (mobile repo)

- [ ] 2.1 Write `supabase/tests/tenant_isolation.sql`: two orgs and three users, simulated with `set local role authenticated` and `request.jwt.claims`. Cover one scenario per spec requirement. The script runs inside `begin … rollback` and raises on any failed expectation

## 3. Clients

- [ ] 3.1 Mobile `src/services/api.ts`: `createFramework` / `cloneFramework` send `owner_organization_id`. Verify with `npm run typecheck` in the mobile repo
- [ ] 3.2 Web `src/services/api.ts`: same change. Verify with `npm run typecheck` in the web repo

## Workflow follow-up

- Run 2.1 against a Supabase branch database (needs owner approval and credentials)
- Apply 0028 to the live project (needs owner approval)
- Archive the change: `openspec archive fix-rls-tenant-isolation`
