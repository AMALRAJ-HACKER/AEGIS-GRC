export type CheckResultState = 'pass' | 'fail' | 'unknown';

export type CheckSource = 'github' | 'aws_snapshot' | (string & {});

export interface CheckFetchError {
  status?: number;
  code?: string;
  message: string;
}

export interface CheckDecision {
  result: CheckResultState;
  reason: string;
}

export type CheckSeverity = 'critical' | 'high' | 'medium' | 'low';

/** Cross-framework references a check provides evidence for (display only). */
export interface CheckFrameworkRefs {
  soc2?: readonly string[];
  iso27001?: readonly string[];
  /** Indian regulations, e.g. DPDP Act 2023 §8(5). */
  india?: readonly string[];
}

export interface ControlCheckDefinition {
  id: string;
  version: number;
  source: CheckSource;
  title: string;
  description: string;
  /** SOC 2 control codes persisted to check_results.control_code. */
  linkedControlIds: readonly string[];
  evaluate: (input: unknown, now?: Date) => CheckDecision;
  severity?: CheckSeverity;
  frameworks?: CheckFrameworkRefs;
  /** How to fix a failure, shown to the user (may contain a copyable snippet). */
  remediation?: string;
  /** Optional copy-paste fix, e.g. a DNS record or server config. */
  fixSnippet?: (input: unknown) => string | null;
  /** True when AEGIS can open a pull request that fixes the failure. */
  autoFixPr?: boolean;
}

export interface EvidenceRecord {
  id: string;
  organization_id: string;
  source: CheckSource;
  account_repo_id: string;
  raw_payload: unknown;
  sha256_hash: string;
  captured_at: string;
}

export interface CheckResultRecord {
  id?: string;
  organization_id: string;
  check_id: string;
  result: CheckResultState;
  evidence_id: string;
  control_id: string | null;
  control_code: string;
  rule_version: number;
  reason: string;
  evaluated_at: string;
  evaluated_by: string | null;
}

export interface RunChecksInput {
  organizationId: string;
  source: CheckSource;
  accountRepoId: string;
  rawPayload: unknown;
  evidenceId?: string;
  capturedAt?: string;
  now?: Date;
  evaluatedBy?: string | null;
  controlIdByCode?: Record<string, string>;
}

export interface RunChecksOutput {
  evidence: EvidenceRecord;
  results: CheckResultRecord[];
}
