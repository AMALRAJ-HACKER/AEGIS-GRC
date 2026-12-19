# Design

## Context

See proposal.md. Mobile is already the deploy source (project memory, 2026-12-16), and the Supabase CLI config (`supabase/config.toml`) is in mobile.

## Goals / Non-Goals

**Goals:** a single source; retired files kept for history; drift blocked in CI.

**Non-Goals:** renumbering mobile's duplicate numbers (`0003_*` ×2, `0015_*` ×2). Renaming applied migrations changes their recorded versions and is riskier than the duplication. Merging the repos into a monorepo is also out of scope (possible later).

## Decisions

1. **Mobile over web as the source.** It already has 0001–0027, all edge functions and `config.toml`. *Alternative:* a new `aegis-grc-backend` repo. That is cleaner but needs a new repo and new CI, which is premature before the product sells.
2. **`supabase/legacy/web-only/` sits outside `supabase/migrations/`**, so the CLI ignores it.
3. **The drift check is a Node script.** It works without extra dependencies and runs in the existing CI. It fails on any file under `supabase/migrations/**` or `supabase/functions/**` except the allowlisted paths that hold the owner's uncommitted work (`supabase/functions/ai-assistant/`, `supabase/functions/.env.example`). The allowlist is removed when the owner moves them.
4. **Vendor the pure evaluators instead of reaching across repos.** `src/vendor/aegis-checks/` holds copies of `domainAudit.ts`, `githubSecurityAudit.ts` and `awsAudit.ts`. `npm run sync:checks` refreshes them, and `check:schema` fails CI on any difference. The web `tsconfig` lib moves to ES2022 because mobile's `awsAudit.ts` uses `Array.prototype.at`. *Alternative:* an npm package for the evaluators. Deferred: too much release overhead for three files.
5. **Detect a broken 0010 instead of guessing.** The inspection query checks `pg_trigger` for `trg_audit_evidence_delete`. 0028 drops that trigger and its function in any case, which is safe whether or not they exist.

## Risks / Trade-offs

- [The owner's local web workflow runs `supabase` commands from the web repo] → The README gives the mobile-repo commands.
- [Uncommitted `ai-assistant` edits in both repos diverge further] → The allowlist is temporary and flagged in the CI output.

## Migration Plan

No database change. Rollback = revert the commits.
