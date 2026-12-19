# Vendored check evaluators. Do not edit here.

These files are **byte-identical copies** of the pure evaluators in the mobile repo
(`AEGIS-GRC-MOBILE/supabase/functions/_shared/`), which is the single source of truth
for the Supabase backend. The edge functions run them on the server. The web app imports
them only to show check descriptions, crosswalks and previews. It never records results.

To change a check, edit it in the mobile repo, then run:

    npm run sync:checks        # copies from ../aegis-grc-opencode
    npm run check:schema       # verifies the copies are identical (CI does this too)

OpenSpec change: `consolidate-supabase-migrations`.
