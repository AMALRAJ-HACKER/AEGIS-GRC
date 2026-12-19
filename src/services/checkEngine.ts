import { supabase } from '@/lib/supabase';
import {
  CONTROLS_CHECKS,
  redactGitHubSecrets,
  type CheckResultRecord,
  type CheckResultState,
  type ControlCheckDefinition,
  type EvidenceRecord,
} from '@/lib/checkEngine';

export interface StoredCheckResult extends CheckResultRecord {
  id: string;
  created_at: string;
  check?: {
    id: string;
    title: string;
    description: string | null;
    source: string;
    version: number;
    linked_control_ids: string[];
  } | null;
  evidence?: {
    id: string;
    title: string;
    source: string;
    account_repo_id: string | null;
    raw_payload: unknown;
    sha256_hash: string | null;
    captured_at: string | null;
  } | null;
}

export interface RunCheckScanParams {
  organizationId: string;
  userId: string;
  /** Only server-collected sources can be scanned from the app. */
  source: 'github';
  github?: {
    owner: string;
    repo: string;
    org?: string;
    token?: string;
  };
  accountRepoId?: string;
}

export interface RunCheckScanResponse {
  evidence: EvidenceRecord;
  results: CheckResultRecord[];
  sourceMode: 'edge';
}

export interface ControlsCheckRow {
  id: string;
  version: number;
  source: string;
  title: string;
  description: string | null;
  linked_control_ids: string[];
  is_active: boolean;
}

export async function fetchControlsChecksRows(): Promise<ControlsCheckRow[]> {
  const { data, error } = await supabase
    .from('controls_checks')
    .select('id, version, source, title, description, linked_control_ids, is_active')
    .eq('is_active', true)
    .order('id');
  if (error) throw error;
  return (data ?? []) as ControlsCheckRow[];
}

export async function fetchControlsChecksRegistry(): Promise<ControlCheckDefinition[]> {
  try {
    const data = await fetchControlsChecksRows();
    if (!data.length) return [...CONTROLS_CHECKS];
    const localMap = new Map(CONTROLS_CHECKS.map((c) => [c.id, c]));
    return data.map((row) => {
      const local = localMap.get(row.id);
      return {
        id: row.id,
        version: Number(row.version ?? local?.version ?? 1),
        source: row.source ?? local?.source ?? 'unknown',
        title: row.title ?? local?.title ?? row.id,
        description: row.description ?? local?.description ?? '',
        linkedControlIds: Array.isArray(row.linked_control_ids)
          ? row.linked_control_ids
          : [...(local?.linkedControlIds ?? [])],
        evaluate: local
          ? local.evaluate
          : () => ({ result: 'unknown' as CheckResultState, reason: 'No local evaluator registered.' }),
      };
    });
  } catch {
    return [...CONTROLS_CHECKS];
  }
}

export async function fetchCheckResultsForOrg(
  orgId: string,
  controlCode?: string,
): Promise<StoredCheckResult[]> {
  let query = supabase
    .from('check_results')
    .select(
      '*, check:controls_checks(id, title, description, source, version, linked_control_ids), evidence:evidence(id, title, source, account_repo_id, raw_payload, sha256_hash, captured_at)',
    )
    .eq('organization_id', orgId)
    .order('evaluated_at', { ascending: false })
    .limit(100);

  if (controlCode) {
    query = query.eq('control_code', controlCode);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as StoredCheckResult[];
}

export async function fetchEvidenceChecks(orgId: string, evidenceId: string, checkIds?: string[]) {
  let query = supabase
    .from('check_results')
    .select('id, check_id, control_code, result, reason, evaluated_at, rule_version, check:controls_checks(title, source)')
    .eq('organization_id', orgId)
    .eq('evidence_id', evidenceId)
    .order('check_id')
    .order('control_code');
  if (checkIds?.length) query = query.in('check_id', checkIds);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row: any) => ({
    ...row,
    check: Array.isArray(row.check) ? row.check[0] ?? null : row.check,
  }));
}

/** Example snapshot that pre-fills the Settings dialog. Never evaluated as automated evidence. */
export const SAMPLE_AWS_PASS_SNAPSHOT = {
  accountId: '123456789012',
  region: 'ap-south-1',
  snapshotCapturedAt: new Date().toISOString(),
  iam: {
    accountSummary: { AccountMFAEnabled: 1 },
    users: [
      { userName: 'sec-admin', hasConsoleAccess: true, mfaEnabled: true },
      { userName: 'ci-bot', hasConsoleAccess: false, mfaEnabled: false },
    ],
    accessKeys: [
      {
        accessKeyId: 'AKIAEXAMPLE001',
        status: 'Active',
        createDate: new Date(Date.now() - 15 * 86400000).toISOString(),
      },
    ],
  },
  s3: {
    buckets: [
      {
        name: 'aegis-prod-audit-logs',
        defaultEncryptionEnabled: true,
        publicAccessBlock: {
          BlockPublicAcls: true,
          IgnorePublicAcls: true,
          BlockPublicPolicy: true,
          RestrictPublicBuckets: true,
        },
      },
    ],
  },
  cloudtrail: {
    trails: [
      { name: 'org-trail', isMultiRegionTrail: true, isLogging: true },
    ],
  },
  encryption: { ebsDefaultEncryptionEnabled: true },
  ec2: {
    securityGroups: [
      {
        groupId: 'sg-0123456789abcdef0',
        groupName: 'app-https-only',
        ingressRules: [{ ipProtocol: 'tcp', fromPort: 443, toPort: 443, cidrs: ['0.0.0.0/0'] }],
      },
    ],
  },
};

/** Raised when the server-side collector cannot run a scan. Nothing is recorded. */
export class ScanUnavailableError extends Error {
  constructor(reason: string) {
    super(
      `Automated checks run on the AEGIS server and it could not complete this scan (${reason}). ` +
        'Nothing was recorded. Try again, or check the connection in Settings.',
    );
    this.name = 'ScanUnavailableError';
  }
}

/**
 * Runs a compliance scan on the server (`run-compliance-checks` edge function).
 * Evidence and check results are written only by the server, with the raw
 * payload, its SHA-256 hash and the rule version (OpenSpec: evidence-integrity).
 * There is deliberately no browser fallback: if the server cannot run the
 * scan, it fails and nothing is written.
 */
export async function runComplianceCheckScan(
  params: RunCheckScanParams,
  invoke: typeof supabase.functions.invoke = supabase.functions.invoke.bind(supabase.functions),
): Promise<RunCheckScanResponse> {
  let data: any;
  let error: any;
  try {
    ({ data, error } = await invoke('run-compliance-checks', {
      body: {
        organization_id: params.organizationId,
        source: params.source,
        github: params.github,
        account_repo_id: params.accountRepoId,
      },
    }));
  } catch (err: any) {
    throw new ScanUnavailableError(redactGitHubSecrets(String(err?.message ?? err)));
  }
  if (data?.error) throw new ScanUnavailableError(redactGitHubSecrets(String(data.error)));
  if (error) throw new ScanUnavailableError(redactGitHubSecrets(String(error?.message ?? error)));
  if (!data?.evidence || !Array.isArray(data?.results)) {
    throw new ScanUnavailableError('the server returned an incomplete response');
  }
  return { evidence: data.evidence, results: data.results, sourceMode: 'edge' };
}
