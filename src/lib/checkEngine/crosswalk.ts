// Which automated checks support which DPDP / CERT-In controls, and why.
// Mirrors public.check_control_crosswalk (migration 0024); crosswalk.test.ts
// fails if the two drift apart. The database copies each check result to
// these controls; this file lets the UI show them.

export interface CrosswalkEntry {
  checkId: string;
  controlCode: string;
  rationale: string;
}

export const CHECK_CROSSWALK: readonly CrosswalkEntry[] = [
  { checkId: 'dom-https-valid', controlCode: 'DPDP-S8(5)', rationale: 'Encrypts personal data in transit to the website (Rule 6 encryption).' },
  { checkId: 'dom-http-redirect', controlCode: 'DPDP-S8(5)', rationale: 'No personal data is collected over unencrypted HTTP (Rule 6 encryption).' },
  { checkId: 'dom-hsts', controlCode: 'DPDP-S8(5)', rationale: 'Browsers cannot be downgraded to unencrypted HTTP (Rule 6 encryption).' },
  { checkId: 'dom-no-exposed-files', controlCode: 'DPDP-S8(5)', rationale: 'Source code and secrets that guard personal data are not publicly downloadable.' },
  { checkId: 'gh-secret-scanning', controlCode: 'DPDP-S8(5)', rationale: 'Leaked credentials that could expose personal data are detected.' },
  { checkId: 'gh-push-protection', controlCode: 'DPDP-S8(5)', rationale: 'Credentials are blocked before they reach the repository.' },
  { checkId: 'gh-dependabot-alerts', controlCode: 'DPDP-S8(5)', rationale: 'Known vulnerabilities in software that processes personal data are reported.' },
  { checkId: 'gh-no-critical-vulns', controlCode: 'DPDP-S8(5)', rationale: 'No open critical or high vulnerabilities in code that processes personal data.' },
  { checkId: 'gh-org-2fa', controlCode: 'DPDP-S8(5)', rationale: 'Access to source code is protected by two-factor authentication (Rule 6 access control).' },
  { checkId: 'aws-root-mfa', controlCode: 'DPDP-S8(5)', rationale: 'The cloud root account is protected by MFA (Rule 6 access control).' },
  { checkId: 'aws-iam-users-mfa', controlCode: 'DPDP-S8(5)', rationale: 'Cloud console users are protected by MFA (Rule 6 access control).' },
  { checkId: 'aws-s3-public-access-block', controlCode: 'DPDP-S8(5)', rationale: 'Storage buckets cannot be made public by mistake.' },
  { checkId: 'aws-ebs-s3-encryption', controlCode: 'DPDP-S8(5)', rationale: 'Personal data at rest in cloud storage is encrypted (Rule 6 encryption).' },
  { checkId: 'aws-cloudtrail-enabled', controlCode: 'DPDP-S8(5)', rationale: 'Cloud activity is logged so breaches can be detected and investigated (Rule 6 logging).' },
  { checkId: 'aws-cloudtrail-enabled', controlCode: 'DPDP-S8-LOGS', rationale: 'Cloud activity logs are being recorded; confirm the trail bucket keeps them for at least one year.' },
  { checkId: 'aws-cloudtrail-enabled', controlCode: 'CI-2', rationale: 'Cloud activity logs are being recorded; confirm the trail bucket keeps them for at least 180 days.' },
];

/** Controls a check supports beyond its own linked controls. */
export function crosswalkFor(checkId: string): CrosswalkEntry[] {
  return CHECK_CROSSWALK.filter((e) => e.checkId === checkId);
}

/** Why a check supports a control, when it does so through the crosswalk. */
export function crosswalkRationale(checkId: string, controlCode: string): string | null {
  return CHECK_CROSSWALK.find((e) => e.checkId === checkId && e.controlCode === controlCode)?.rationale ?? null;
}

/** Short label for display, e.g. "DPDP s.8(5)" or "CERT-In CI-2". */
export function indiaLabel(controlCode: string): string {
  if (controlCode.startsWith('DPDP-')) {
    const rest = controlCode.slice(5);
    return rest.startsWith('S') ? `DPDP s.${rest.slice(1)}` : `DPDP ${rest}`;
  }
  if (controlCode.startsWith('CI-')) return `CERT-In ${controlCode}`;
  return controlCode;
}
