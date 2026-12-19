# Proposal

## Why

Two repos ship Supabase code for one database. The web repo carries 13 migration files and 2 functions. Ten of the migrations are byte-identical copies of mobile files. Three are **web-only** and none of them are safe:

- `001_knowledge_base_engine.sql` fails to run: `ENABLE ROW LESECURITY` is a typo on 7 lines. It also creates tables no code uses.
- `002_framework_management.sql` creates 6 tables with RLS on and no policies. No code uses them.
- `0010_security_rls_hardening.sql` adds an evidence-delete audit trigger that writes `activity_logs(entity_type, entity_id, details)`. Those columns don't exist, so where this migration was applied, **every evidence delete fails**.

The web `_shared/awsAudit.ts` has also drifted from mobile. With two sources, nobody can say what is deployed, and a reviewer cannot audit the schema.

## What Changes

- The mobile repo `supabase/` is declared the **only** source for migrations, edge functions, SQL tests and rollbacks.
- The web repo's `supabase/migrations/` and `supabase/functions/` are removed and replaced with `supabase/README.md`, which points to the mobile repo. The web app imports three pure check evaluators (domain, GitHub security, AWS) for display and previews. These move to `src/vendor/aegis-checks/` as byte-identical copies of mobile `_shared/`, and the drift check compares them. Web unit tests that cross-check SQL read the migrations from the mobile repo (`MOBILE_REPO`), which CI checks out. The web repo's `supabase/functions/.env.example` and `ai-assistant` have uncommitted owner edits and are **left untouched** until the owner moves them.
- The three web-only migrations move to the mobile repo as `supabase/legacy/web-only/` with a README explaining why they are not applied. The useful intent of 0010 (admin-only delete, audited deletes, append-only log) is implemented correctly in `fix-rls-tenant-isolation` (0028).
- A drift check script (`scripts/check-schema-source.mjs`, web repo) fails CI if migration or function source files reappear in the web repo.
- A read-only `supabase/scripts/list-applied-migrations.sql` (mobile) lets the owner see which migrations the live database has applied, including whether web 0010 was ever applied. The owner runs it.

## Capabilities

### New Capabilities
- `schema-source-of-truth`: where database schema and server functions are defined, and how drift between the repos is detected

### Modified Capabilities
(none)

## Impact

- Repos: web (removals, README, drift script, CI step) and mobile (legacy folder, applied-migrations query).
- No database change.
- **Risk to the owner's uncommitted work:** removals touch only committed, identical files. Uncommitted edits stay in the working tree.
