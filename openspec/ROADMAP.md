# AEGIS GRC: Product Roadmap (OpenSpec)

Each line under a phase is one OpenSpec change (`openspec/changes/<name>/`).
A change is done when its tasks are checked, `openspec validate <name>` passes,
it is reviewed on a branch, and it is archived into `openspec/specs/`.

## Positioning: why a customer pays us instead of Vanta, Sprinto or Scrut

| Market complaint | What we do |
|---|---|
| Vanta costs $14k–23k a year plus add-ons, and charges per framework | Flat rupee pricing that includes every framework |
| False or noisy alerts | Every automated result keeps its raw payload, SHA-256 hash and rule version, plus a "why it failed" reason. Results that can't be determined show as `unknown`, never as `pass` |
| Vague AI answers | AI answers cite the control, evidence or clause they rely on, or say "unknown" |
| Rigid risk tools | Configurable scoring and treatment workflows tied to controls |
| DPDP tools that are only checklists | DPDP operations: consent ledger, rights-request SLA clocks, breach countdowns, DPIAs. All must be live before DPDP's main duties start on **13 May 2027** |
| Separate incident processes for each regulator | One incident clock that tracks CERT-In (6 h), RBI (6 h) and DPDP (72 h report) deadlines together |
| Auditors don't trust screenshots | Evidence that counts toward readiness is either captured server-side or approved by a named reviewer, and it is append-only |
| Approvals pile up | Approve evidence, policies and agent actions from the mobile app |

## Phase 0: Trust fixes (must land before any sale)

The pitch is that auditors can trust the platform. That pitch is false while these four gaps exist.

1. `fix-rls-tenant-isolation`: close the cross-tenant read/write holes and stop anyone forging check results.
2. `remove-browser-evidence-writes`: only the server can create automated evidence or check results.
3. `consolidate-supabase-migrations`: the mobile repo's `supabase/` becomes the only database source. The broken web-only migrations get retired.
4. `make-ci-honest`: CI fails when tests, typecheck or the audit fail, and the summary reports real results.

## Phase 1: Sellable core (DPDP deadline driven)

- `add-plans-and-billing`: rupee plans, seat and entity limits enforced in the database, Razorpay subscriptions with verified webhooks, invoices with GST
- `add-dpdp-consent-ledger`: consent notices with versions, an append-only consent and withdrawal ledger, and an API/SDK for capture
- `add-dpia-workflow`: DPIA and Significant Data Fiduciary assessments tied to risks and controls
- `unify-incident-clock`: a single incident record with parallel CERT-In, RBI and DPDP deadlines, escalation notices, and a regulator-ready export
- `add-trust-center`: a public trust page plus an NDA-gated document room. This unblocks the customer's own sales
- `add-questionnaire-automation`: import a security questionnaire (CSV/XLSX), answer it from approved evidence and policies with citations, route answers to a reviewer, then export

## Phase 2: Retention and expansion

- `add-mobile-approvals`: push notifications and one-tap approve/reject for evidence, policies and agent actions
- `add-vendor-risk-lifecycle`: vendor tiering, questionnaires sent to vendors, contract and DPA tracking, and renewal reviews
- `add-auditor-portal`: read-only auditor seats, scoped evidence requests, and comment threads
- `add-continuous-monitoring-alerts`: drift alerts with rate limits and a "why it failed" reason, Slack and email
- `add-access-reviews`: quarterly user-access reviews pulled from integrations (GitHub, AWS, Google Workspace)
- `promote-iso27001-to-core`: ISO 27001:2022 mapped onto existing SOC 2 evidence

## Phase 3: Scale

- RBI cyber-security framework and SEBI CSCRF as core frameworks
- Partner/MSP multi-entity console (one login, many client workspaces)
- Data residency options (India region only) and customer-managed keys

## Decisions the owner still needs to make

1. **Supabase project**: which project is canonical (dev vs prod). Nothing is applied to a live database without an explicit yes.
2. **Push access**: this machine has no `gh` CLI. Do branches get pushed over HTTPS with the owner's credential, or does the owner push them?
3. **Rupee pricing tiers.** Starting proposal, to be validated:
   - Starter ₹2.5L/yr: 1 entity, 25 seats, all frameworks
   - Growth ₹6L/yr: 3 entities, 100 seats, trust center, questionnaires
   - Enterprise: custom, adds SSO, an auditor portal and data residency
4. **First frameworks**: SOC 2, DPDP and CERT-In are core today (see project memory). Should RBI move into Phase 1 for BFSI prospects?
