# Tasks

## 1. Database (mobile repo)

- [ ] 1.1 Write `supabase/migrations/0029_server_only_automated_evidence.sql` extending `evidence_insert_defaults()`. Add the scenarios to `supabase/tests/evidence_integrity.sql` (client approved → pending; client `github` source → refused; service role insert → allowed)
- [ ] 1.2 Write `supabase/rollbacks/0029_server_only_automated_evidence_down.sql`

## 2. Web client

- [ ] 2.1 Remove the browser fallback and `persistScanOutput` from `src/services/checkEngine.ts`, and surface the edge error. Verify with a vitest unit test in which a failed edge call throws and performs no inserts
- [ ] 2.2 Remove the AWS snapshot paste source from `src/pages/SettingsPage.tsx`. Verify with `npm run typecheck` and the Settings dialog showing GitHub only
- [ ] 2.3 Run `npm test` and `npm run typecheck` in the web repo; both pass

## Workflow follow-up

- Apply 0029 to the live project after owner approval
- Owner reviews any existing client-created automated evidence (query in design.md)
- `openspec archive remove-browser-evidence-writes`
