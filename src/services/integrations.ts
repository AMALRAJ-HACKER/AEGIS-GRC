import {
  fetchCheckResultsForOrg,
  fetchControlsChecksRows,
  runComplianceCheckScan,
  type ControlsCheckRow,
  type StoredCheckResult,
} from '@/services/checkEngine';

export interface ConnectorCatalogEntry {
  id: string;
  name: string;
  description: string;
  checksCount: number;
  linkedControls: string[];
  checks: ControlsCheckRow[];
}

export interface ConnectorTarget {
  id: string;
  source: string;
  sourceName: string;
  accountRepoId: string;
  lastScanAt: string;
  evidenceId: string;
  sha256Hash: string | null;
  passCount: number;
  failCount: number;
  unknownCount: number;
}

const SOURCE_LABELS: Record<string, string> = {
  github: 'GitHub',
  aws_snapshot: 'AWS Snapshot',
  aws_live: 'AWS',
  github_security: 'GitHub Security',
  domain: 'Domain & Website',
};

function formatSourceName(source: string): string {
  if (SOURCE_LABELS[source]) return SOURCE_LABELS[source];
  return source
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

/**
 * Loads the live connector catalog from Supabase `public.controls_checks`
 * (seeded by 0013_compliance_check_engine.sql). Never hardcoded.
 */
export async function fetchIntegrations(): Promise<ConnectorCatalogEntry[]> {
  const rows = await fetchControlsChecksRows();
  const bySource = new Map<string, ControlsCheckRow[]>();

  for (const row of rows) {
    const list = bySource.get(row.source) ?? [];
    list.push(row);
    bySource.set(row.source, list);
  }

  // Sort github first, then alphabetical by label
  const entries = Array.from(bySource.entries()).sort(([a], [b]) => {
    if (a === 'github' && b !== 'github') return -1;
    if (b === 'github' && a !== 'github') return 1;
    return a.localeCompare(b);
  });

  return entries.map(([source, checks]) => {
    const controls = Array.from(
      new Set(checks.flatMap((c) => (Array.isArray(c.linked_control_ids) ? c.linked_control_ids : []))),
    ).sort();
    const controlSummary = controls.length ? ` · ${controls.join(', ')}` : '';
    return {
      id: source,
      name: formatSourceName(source),
      description: `${checks.length} deterministic ${checks.length === 1 ? 'check' : 'checks'}${controlSummary}`,
      checksCount: checks.length,
      linkedControls: controls,
      checks,
    };
  });
}

/**
 * Derives active connected targets (repositories / cloud accounts) from live
 * `check_results` + append-only `evidence` rows for the organization.
 */
export async function fetchConnections(orgId: string): Promise<ConnectorTarget[]> {
  const results = await fetchCheckResultsForOrg(orgId);
  const byTarget = new Map<string, StoredCheckResult[]>();

  for (const row of results) {
    const source = row.check?.source ?? row.evidence?.source ?? 'unknown';
    const target = row.evidence?.account_repo_id ?? 'unknown-target';
    const key = `${source}::${target}`;
    const list = byTarget.get(key) ?? [];
    list.push(row);
    byTarget.set(key, list);
  }

  return Array.from(byTarget.entries()).map(([key, rows]) => {
    const latest = rows[0];
    const source = latest.check?.source ?? latest.evidence?.source ?? 'unknown';
    const accountRepoId = latest.evidence?.account_repo_id ?? 'unknown-target';
    const latestEvidenceId = latest.evidence_id;
    const latestBatch = rows.filter((r) => r.evidence_id === latestEvidenceId);

    return {
      id: key,
      source,
      sourceName: formatSourceName(source),
      accountRepoId,
      lastScanAt: latest.evaluated_at,
      evidenceId: latestEvidenceId,
      sha256Hash: latest.evidence?.sha256_hash ?? null,
      passCount: latestBatch.filter((r) => r.result === 'pass').length,
      failCount: latestBatch.filter((r) => r.result === 'fail').length,
      unknownCount: latestBatch.filter((r) => r.result === 'unknown').length,
    };
  });
}

export async function createConnection(
  orgId: string,
  userId: string,
  payload: {
    source: 'github' | 'aws_snapshot';
    github?: { owner: string; repo: string; org?: string; token?: string };
    awsSnapshot?: unknown;
  },
) {
  return runComplianceCheckScan({
    organizationId: orgId,
    userId,
    source: payload.source,
    github: payload.github,
    awsSnapshot: payload.awsSnapshot,
  });
}

export { fetchCheckResultsForOrg, runComplianceCheckScan };
