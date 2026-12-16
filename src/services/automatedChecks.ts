import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  collectDomainBrowser,
  normalizeDomain,
} from '../../supabase/functions/_shared/domainAudit';
import {
  CONTROLS_CHECKS,
  fetchGitHubSecurityPayload,
  getChecksBySource,
  runChecks,
  stripSensitiveFields,
  type CheckResultState,
  type ControlCheckDefinition,
} from '@/lib/checkEngine';

export type AutoSource = 'domain' | 'github_security';

export interface CheckOutcome {
  check: ControlCheckDefinition;
  result: CheckResultState;
  reason: string;
}

export interface AutoScan {
  id: string;
  source: AutoSource;
  target: string;
  capturedAt: string;
  sha256: string | null;
  payload: unknown;
  outcomes: CheckOutcome[];
  /** server = easy-checks function (saved); browser = local preview (not saved); stored = loaded from history. */
  collector: 'server' | 'browser' | 'stored';
  persisted: boolean;
  persistNote?: string;
}

export interface CheckTarget {
  id: string;
  organization_id: string;
  source: AutoSource;
  target: string;
  enabled: boolean;
  next_run_at: string;
  last_run_at: string | null;
  last_status: 'pass' | 'fail' | 'unknown' | 'error' | null;
  last_error: string | null;
  last_evidence_id: string | null;
  created_at: string;
}

const NOT_DEPLOYED_NOTE =
  'Preview only, not saved. Deploy the easy-checks function so scans are evaluated and saved on the server.';

function outcomesFrom(source: AutoSource, results: { check_id: string; result: CheckResultState; reason: string | null }[]): CheckOutcome[] {
  const byId = new Map<string, { result: CheckResultState; reason: string }>();
  results.forEach((r) => { if (!byId.has(r.check_id)) byId.set(r.check_id, { result: r.result, reason: r.reason ?? '' }); });
  return getChecksBySource(source)
    .filter((c) => byId.has(c.id))
    .map((check) => ({ check, ...(byId.get(check.id) as { result: CheckResultState; reason: string }) }));
}

/** Normalises user input to the canonical target the server stores. */
export function normalizeTarget(source: AutoSource, input: string): string | null {
  if (source === 'domain') return normalizeDomain(input);
  const m = input.trim().replace(/\.git$/, '').replace(/\/$/, '').match(/(?:github\.com[/:])?([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100})$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

type ServerResult =
  | { kind: 'ok'; scan: AutoScan }
  | { kind: 'not_deployed' };

/** Runs the scan on the easy-checks Edge Function, which evaluates and saves it. */
async function scanOnServer(organizationId: string, source: AutoSource, target: string, token?: string): Promise<ServerResult> {
  const { data, error } = await supabase.functions.invoke('easy-checks', {
    body: { action: 'scan', organization_id: organizationId, source, target, token: token || undefined },
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const status = error.context?.status;
      const body = await error.context?.json?.().catch(() => null);
      if (status === 404 && !body?.error) return { kind: 'not_deployed' };
      throw new Error(body?.error ?? `Scan failed (HTTP ${status}).`);
    }
    return { kind: 'not_deployed' }; // network / relay error: function unreachable
  }
  const ev = data?.evidence;
  if (!ev?.id) throw new Error('Unexpected response from easy-checks.');
  return {
    kind: 'ok',
    scan: {
      id: ev.id,
      source,
      target: ev.account_repo_id ?? target,
      capturedAt: ev.captured_at,
      sha256: ev.sha256_hash ?? null,
      payload: ev.raw_payload,
      outcomes: outcomesFrom(source, data.outcomes ?? []),
      collector: 'server',
      persisted: true,
    },
  };
}

/** Browser preview used only when the function isn't deployed. Nothing is saved. */
function previewLocally(source: AutoSource, target: string, payload: unknown): AutoScan {
  const out = runChecks({ organizationId: 'preview', source, accountRepoId: target, rawPayload: stripSensitiveFields(payload) });
  return {
    id: out.evidence.id,
    source,
    target,
    capturedAt: out.evidence.captured_at,
    sha256: out.evidence.sha256_hash,
    payload: out.evidence.raw_payload,
    outcomes: outcomesFrom(source, out.results),
    collector: 'browser',
    persisted: false,
    persistNote: NOT_DEPLOYED_NOTE,
  };
}

export async function runDomainScan(organizationId: string, input: string): Promise<AutoScan> {
  const domain = normalizeTarget('domain', input);
  if (!domain) throw new Error('Enter a public domain name such as example.com.');
  const server = await scanOnServer(organizationId, 'domain', domain);
  if (server.kind === 'ok') return server.scan;
  return previewLocally('domain', domain, await collectDomainBrowser(domain));
}

/** The token goes to GitHub (or to the easy-checks function over HTTPS) for this scan only; it is never stored. */
export async function runGitHubSecurityScan(organizationId: string, input: string, token?: string): Promise<AutoScan> {
  const repo = normalizeTarget('github_security', input);
  if (!repo) throw new Error('Enter a repository as owner/repo or a GitHub URL.');
  const server = await scanOnServer(organizationId, 'github_security', repo, token);
  if (server.kind === 'ok') return server.scan;
  const [owner, name] = repo.split('/');
  const payload = await fetchGitHubSecurityPayload({ owner, repo: name, token });
  if (payload.fetchError) {
    throw new Error(`Could not read ${repo}: ${payload.fetchError.message}${payload.fetchError.status === 404 ? ' (private repositories need a token)' : ''}`);
  }
  return previewLocally('github_security', repo, payload);
}

/** Most recent saved scans for the organization, rebuilt from evidence + check_results. */
export async function fetchRecentAutoScans(organizationId: string, limit = 12): Promise<AutoScan[]> {
  const { data, error } = await supabase
    .from('evidence')
    .select('id, source, account_repo_id, raw_payload, sha256_hash, captured_at, check_results(check_id, result, reason)')
    .eq('organization_id', organizationId)
    .in('source', ['domain', 'github_security'])
    .order('captured_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((row: any) => ({
    id: row.id,
    source: row.source as AutoSource,
    target: row.account_repo_id ?? '—',
    capturedAt: row.captured_at,
    sha256: row.sha256_hash,
    payload: row.raw_payload,
    outcomes: outcomesFrom(row.source, row.check_results ?? []),
    collector: 'stored' as const,
    persisted: true,
  }));
}

// ---------------------------------------------------------------------------
// Daily monitoring (check_targets, migration 0020)
// ---------------------------------------------------------------------------

export async function fetchCheckTargets(organizationId: string): Promise<CheckTarget[]> {
  const { data, error } = await supabase
    .from('check_targets')
    .select('id, organization_id, source, target, enabled, next_run_at, last_run_at, last_status, last_error, last_evidence_id, created_at')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });
  if (error) {
    if (/check_targets/.test(error.message) && /does not exist|schema cache/i.test(error.message)) {
      throw new Error('Daily monitoring needs migration 0020_easy_checks_server_only_and_monitoring.sql.');
    }
    throw error;
  }
  return (data ?? []) as CheckTarget[];
}

export async function addCheckTarget(organizationId: string, userId: string, source: AutoSource, target: string) {
  const normalized = normalizeTarget(source, target);
  if (!normalized) throw new Error('Invalid target.');
  const { error } = await supabase
    .from('check_targets')
    .insert({ organization_id: organizationId, source, target: normalized, enabled: true, created_by: userId });
  if (error && error.code !== '23505') throw error; // 23505: already monitored
}

export async function setCheckTargetEnabled(id: string, enabled: boolean) {
  const { error } = await supabase.from('check_targets').update({ enabled, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export async function removeCheckTarget(id: string) {
  const { error } = await supabase.from('check_targets').delete().eq('id', id);
  if (error) throw error;
}

/** Key the database uses for a remediation task opened by a failing check (migration 0021). */
export const automationKey = (checkId: string, target: string) => `check:${checkId}:${target}`;

/** Open remediation tasks for the given automation keys, keyed by automation_key. */
export async function fetchOpenCheckTasks(organizationId: string, keys: string[]): Promise<Record<string, { id: string; title: string; status: string }>> {
  if (!organizationId || !keys.length) return {};
  const { data, error } = await supabase
    .from('tasks')
    .select('id, title, status, automation_key')
    .eq('organization_id', organizationId)
    .in('automation_key', keys)
    .in('status', ['todo', 'in_progress', 'blocked', 'pending_review']);
  if (error) return {}; // column missing until migration 0021; tasks are optional here
  return Object.fromEntries((data ?? []).map((t: any) => [t.automation_key, { id: t.id, title: t.title, status: t.status }]));
}

export function scanScore(outcomes: CheckOutcome[]) {
  const pass = outcomes.filter((o) => o.result === 'pass').length;
  const fail = outcomes.filter((o) => o.result === 'fail').length;
  const unknown = outcomes.length - pass - fail;
  return { pass, fail, unknown, score: pass + fail ? Math.round((pass / (pass + fail)) * 100) : null };
}

export const AUTOMATED_CHECK_COUNT = CONTROLS_CHECKS.filter((c) => c.source === 'domain' || c.source === 'github_security').length;
