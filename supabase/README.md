# The Supabase backend lives in the mobile repo

Migrations, edge functions, SQL policy tests and rollbacks for the shared AEGIS GRC
backend are defined **only** in the mobile repo:

- GitHub: `AMALRAJ-HACKER/AEGIS-GRC-MOBILE`, directory `supabase/`
- Locally: `../aegis-grc-opencode/supabase/`

Do not add migrations or edge functions here. CI (`npm run check:schema`) fails if you do.

Common commands (run them in the mobile repo):

    supabase migration new <name>                  # next number is 0030+
    ./supabase/tests/run-sql-tests.sh              # throwaway local Postgres: migrations + RLS tests
    psql "$DATABASE_URL" -f supabase/scripts/list-applied-migrations.sql   # read-only live check

The web app uses vendored copies of the pure check evaluators in `src/vendor/aegis-checks/`
(see the README there).

`supabase/functions/ai-assistant/` and `supabase/functions/.env.example` are temporarily
allow-listed because they hold uncommitted local edits. Move them to the mobile repo and
remove them from the allowlist in `scripts/check-schema-source.mjs`.

OpenSpec change: `consolidate-supabase-migrations`.
