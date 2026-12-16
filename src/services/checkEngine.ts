import { supabase } from '@/lib/supabase';
import {
  CONTROLS_CHECKS,
  fetchGitHubCheckPayload,
  redactGitHubSecrets,
  runChecks,
  stripSensitiveFields,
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
  source: 'github' | 'aws_snapshot';
  github?: {
    owner: string;
    repo: string;
    org?: string;
    token?: string;
  };
  awsSnapshot?: unknown;
  accountRepoId?: string;
}

export interface RunCheckScanResponse {
  evidence: EvidenceRecord;
  results: CheckResultRecord[];
  sourceMode: 'edge' | 'local';
}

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

export async function resolveSoc2ControlIds(codes: string[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(codes));
  if (!unique.length) return {};
  try {
    const { data } = await supabase
      .from('framework_controls')
      .select('id, control_id, frameworks!inner(slug)')
      .eq('frameworks.slug', 'soc2')
      .in('control_id', unique);
    const map: Record<string, string> = {};
    (data ?? []).forEach((row: any) => {
      if (row.control_id && row.id) map[row.control_id] = row.id;
    });
    return map;
  } catch {
    return {};
  }
}

export async function runComplianceCheckScan(
  params: RunCheckScanParams,
): Promise<RunCheckScanResponse> {
  // Prefer the Edge Function so any GitHub token never leaves the server boundary.
  try {
    const { data, error } = await supabase.functions.invoke('run-compliance-checks', {
      body: {
        organization_id: params.organizationId,
        source: params.source,
        github: params.github,
        aws_snapshot: params.awsSnapshot,
        account_repo_id: params.accountRepoId,
      },
    });
    if (!error && data?.evidence && Array.isArray(data?.results)) {
      return {
        evidence: data.evidence,
        results: data.results,
        sourceMode: 'edge',
      };
    }
    if (data?.error) throw new Error(String(data.error));
  } catch (err: any) {
    console.warn(
      '[AEGIS] run-compliance-checks edge unavailable, using local deterministic engine:',
      redactGitHubSecrets(String(err?.message ?? err)),
    );
  }

  let accountRepoId = params.accountRepoId?.trim() || 'unknown-target';
  let rawPayload: unknown = params.awsSnapshot ?? null;

  if (params.source === 'github') {
    const owner = params.github?.owner?.trim() ?? '';
    const repo = params.github?.repo?.trim() ?? '';
    accountRepoId = owner && repo ? `${owner}/${repo}` : accountRepoId;
    rawPayload = stripSensitiveFields(
      await fetchGitHubCheckPayload({
        owner,
        repo,
        org: params.github?.org,
        token: params.github?.token,
      }),
    );
  } else {
    const snap = params.awsSnapshot as any;
    if (snap && typeof snap === 'object' && typeof snap.accountId === 'string' && snap.accountId.trim()) {
      accountRepoId = snap.accountId.trim();
    }
  }

  const neededCodes = CONTROLS_CHECKS
    .filter((c) => c.source === params.source)
    .flatMap((c) => [...c.linkedControlIds]);
  const controlIdByCode = await resolveSoc2ControlIds(neededCodes);

  const output = runChecks({
    organizationId: params.organizationId,
    source: params.source,
    accountRepoId,
    rawPayload,
    evaluatedBy: params.userId,
    controlIdByCode,
  });

  await persistScanOutput({
    organizationId: params.organizationId,
    userId: params.userId,
    source: params.source,
    title: `${params.source === 'github' ? 'GitHub' : 'AWS Snapshot'} scan — ${accountRepoId}`,
    accountRepoId,
    output,
  });

  return {
    evidence: output.evidence,
    results: output.results,
    sourceMode: 'local',
  };
}

/**
 * Append-only persistence of one scan: evidence row (SHA-256 hashed raw
 * payload), one check_results row per (check, control), and an activity log.
 */
export async function persistScanOutput(params: {
  organizationId: string;
  userId: string;
  source: string;
  title: string;
  accountRepoId: string;
  output: { evidence: EvidenceRecord; results: CheckResultRecord[] };
}) {
  const { output } = params;
  const { error: evErr } = await supabase.from('evidence').insert({
    id: output.evidence.id,
    organization_id: params.organizationId,
    title: params.title,
    type: 'json',
    description: `Automated ${params.source} compliance evidence capture`,
    owner_id: params.userId,
    file_path: null,
    mime_type: 'application/json',
    status: 'approved',
    version: 1,
    source: output.evidence.source,
    account_repo_id: output.evidence.account_repo_id,
    raw_payload: output.evidence.raw_payload,
    sha256_hash: output.evidence.sha256_hash,
    captured_at: output.evidence.captured_at,
  });
  if (evErr) throw evErr;

  if (output.results.length) {
    const { error: resErr } = await supabase.from('check_results').insert(
      output.results.map((r) => ({
        organization_id: r.organization_id,
        check_id: r.check_id,
        result: r.result,
        evidence_id: r.evidence_id,
        control_id: r.control_id,
        control_code: r.control_code,
        rule_version: r.rule_version,
        reason: r.reason,
        evaluated_at: r.evaluated_at,
        evaluated_by: r.evaluated_by,
      })),
    );
    if (resErr) throw resErr;
  }

  await supabase.from('activity_logs').insert({
    organization_id: params.organizationId,
    actor_id: params.userId,
    action: 'compliance_check_run',
    resource_type: 'evidence',
    resource_id: output.evidence.id,
    metadata: {
      source: params.source,
      account_repo_id: params.accountRepoId,
      sha256_hash: output.evidence.sha256_hash,
      counts: {
        pass: output.results.filter((r) => r.result === 'pass').length,
        fail: output.results.filter((r) => r.result === 'fail').length,
        unknown: output.results.filter((r) => r.result === 'unknown').length,
      },
    },
  });
}
