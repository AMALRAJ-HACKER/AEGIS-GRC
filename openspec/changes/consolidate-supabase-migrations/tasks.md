# Tasks

## 1. Mobile repo

- [x] 1.1 Copy the three web-only migrations to `supabase/legacy/web-only/` with a README stating each one's defect. Verify that `ls supabase/migrations` is unchanged
- [x] 1.2 Add `supabase/scripts/list-applied-migrations.sql` (read-only: `supabase_migrations.schema_migrations` plus the `pg_trigger` check). Verify it contains only `select` statements
- [x] 1.3 In 0028 (fix-rls-tenant-isolation), drop `trg_audit_evidence_delete` / `audit_evidence_deletion()` if present

## 2. Web repo

- [x] 2.1 Remove the committed `supabase/migrations/*`, `supabase/functions/easy-checks/` and `supabase/functions/_shared/` (identical to or older than mobile), and keep `seed_knowledge_base.sql` under the legacy note. Verify with `git status`, which shows only those deletions and that uncommitted owner files are untouched
- [x] 2.2 Add `supabase/README.md` pointing to the mobile repo with the commands to use. Verify by reading it
- [x] 2.3 Add `scripts/check-schema-source.mjs` and `npm run check:schema`. Verify that it passes now and fails when a dummy `supabase/migrations/x.sql` is created
- [x] 2.4 Move the pure evaluators to `src/vendor/aegis-checks/` (identical to mobile), add `npm run sync:checks`, and point the SQL cross-check tests at the mobile repo via `MOBILE_REPO`. Verify that `npm test` passes with 89 tests

## Workflow follow-up

- Owner runs `list-applied-migrations.sql` on the live project and reports whether web 0010 was applied
- `openspec archive consolidate-supabase-migrations`
