import { evaluateDomain, type DomainCheckId } from '../../../supabase/functions/_shared/domainAudit';
import { evaluateGitHubSecurity, type GitHubSecurityCheckId } from './githubSecurity';
import type { ControlCheckDefinition } from './types';
import { crosswalkFor, indiaLabel } from './crosswalk';

/**
 * Easy-setup automated checks:
 *   - "domain": zero setup, type a domain name.
 *   - "github_security": owner/repo plus an optional token.
 * Framework references are informational ("provides evidence for"), and the
 * SOC 2 codes in linkedControlIds are what is persisted to check_results.
 */

const domainOf = (input: unknown) =>
  (input && typeof input === 'object' && typeof (input as any).domain === 'string' ? (input as any).domain : 'example.com') as string;

const oneYearFromNow = () => new Date(Date.now() + 365 * 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z');

const domainCheck = (
  id: DomainCheckId,
  def: Omit<ControlCheckDefinition, 'id' | 'version' | 'source' | 'evaluate'>,
): ControlCheckDefinition => ({ id, version: 1, source: 'domain', evaluate: (input) => evaluateDomain(id, input), ...def });

const githubCheck = (
  id: GitHubSecurityCheckId,
  def: Omit<ControlCheckDefinition, 'id' | 'version' | 'source' | 'evaluate'>,
): ControlCheckDefinition => ({ id, version: 1, source: 'github_security', evaluate: (input) => evaluateGitHubSecurity(id, input), ...def });

const DOMAIN_CHECK_DEFS: ControlCheckDefinition[] = [
  domainCheck('dom-https-valid', {
    title: 'Website served over valid HTTPS',
    description: 'The site answers on HTTPS with a certificate browsers trust.',
    linkedControlIds: ['CC6.7'],
    severity: 'critical',
    frameworks: { soc2: ['CC6.7'], iso27001: ['A.8.24'] },
    remediation: 'Issue a TLS certificate (Let\'s Encrypt, or your CDN or load balancer) and serve the site on port 443.',
  }),
  domainCheck('dom-http-redirect', {
    title: 'HTTP redirects to HTTPS',
    description: 'Plain-HTTP requests are permanently redirected to HTTPS.',
    linkedControlIds: ['CC6.7'],
    severity: 'high',
    frameworks: { soc2: ['CC6.7'], iso27001: ['A.8.24'] },
    remediation: 'Redirect every port-80 request to HTTPS with a 301.',
    fixSnippet: (input) => `# nginx\nserver {\n  listen 80;\n  server_name ${domainOf(input)};\n  return 301 https://$host$request_uri;\n}`,
  }),
  domainCheck('dom-hsts', {
    title: 'HSTS enforced (≥ 180 days)',
    description: 'Strict-Transport-Security stops browsers from downgrading to HTTP.',
    linkedControlIds: ['CC6.7'],
    severity: 'medium',
    frameworks: { soc2: ['CC6.7'], iso27001: ['A.8.24'] },
    remediation: 'Send a Strict-Transport-Security header with max-age of at least one year.',
    fixSnippet: () => `# Response header\nStrict-Transport-Security: max-age=31536000; includeSubDomains\n\n# nginx\nadd_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;`,
  }),
  domainCheck('dom-security-headers', {
    title: 'Browser security headers set',
    description: 'Content-Security-Policy, X-Content-Type-Options and clickjacking protection are present.',
    linkedControlIds: ['CC6.6'],
    severity: 'medium',
    frameworks: { soc2: ['CC6.6'], iso27001: ['A.8.26', 'A.8.28'] },
    remediation: 'Add a Content-Security-Policy, X-Content-Type-Options: nosniff, and frame-ancestors (or X-Frame-Options).',
    fixSnippet: () => `# nginx\nadd_header Content-Security-Policy "default-src 'self'; frame-ancestors 'none'" always;\nadd_header X-Content-Type-Options "nosniff" always;\nadd_header X-Frame-Options "DENY" always;\nadd_header Referrer-Policy "strict-origin-when-cross-origin" always;`,
  }),
  domainCheck('dom-spf', {
    title: 'SPF record restricts email senders',
    description: 'A single SPF record ending in -all or ~all limits who can send mail as the domain.',
    linkedControlIds: ['CC6.6'],
    severity: 'high',
    frameworks: { soc2: ['CC6.6'], iso27001: ['A.5.14', 'A.8.21'] },
    remediation: 'Publish one TXT record at the root that lists your mail providers and ends with ~all (or -all once verified).',
    fixSnippet: (input) => `Type: TXT\nHost: @  (${domainOf(input)})\nValue: v=spf1 include:_spf.google.com ~all\n\n# Replace the include with your provider (e.g. spf.protection.outlook.com for Microsoft 365).`,
  }),
  domainCheck('dom-dmarc', {
    title: 'DMARC enforced (quarantine/reject)',
    description: 'DMARC tells receivers to quarantine or reject spoofed email.',
    linkedControlIds: ['CC6.6'],
    severity: 'high',
    frameworks: { soc2: ['CC6.6'], iso27001: ['A.5.14', 'A.8.21'] },
    remediation: 'Publish a DMARC record with p=quarantine (then p=reject) and a reporting address.',
    fixSnippet: (input) => `Type: TXT\nHost: _dmarc.${domainOf(input)}\nValue: v=DMARC1; p=quarantine; rua=mailto:dmarc@${domainOf(input)}; pct=100; adkim=s; aspf=s`,
  }),
  domainCheck('dom-dnssec', {
    title: 'DNSSEC enabled',
    description: 'DNS answers for the domain are cryptographically signed.',
    linkedControlIds: ['CC6.6'],
    severity: 'low',
    frameworks: { soc2: ['CC6.6'], iso27001: ['A.8.20'] },
    remediation: 'Enable DNSSEC at your DNS provider, then add the DS record it gives you at your domain registrar.',
  }),
  domainCheck('dom-security-txt', {
    title: 'Vulnerability disclosure contact published',
    description: '/.well-known/security.txt (RFC 9116) tells researchers how to report issues.',
    linkedControlIds: ['CC2.3'],
    severity: 'low',
    frameworks: { soc2: ['CC2.3'], iso27001: ['A.5.24', 'A.6.8'] },
    remediation: 'Serve a text file at /.well-known/security.txt with a Contact and an Expires field.',
    fixSnippet: (input) => `# https://${domainOf(input)}/.well-known/security.txt\nContact: mailto:security@${domainOf(input)}\nExpires: ${oneYearFromNow()}\nPreferred-Languages: en\nCanonical: https://${domainOf(input)}/.well-known/security.txt`,
  }),
  domainCheck('dom-no-exposed-files', {
    title: 'No exposed .git or .env files',
    description: 'Source control metadata and environment files are not publicly downloadable.',
    linkedControlIds: ['CC6.1'],
    severity: 'critical',
    frameworks: { soc2: ['CC6.1'], iso27001: ['A.8.4', 'A.8.9'] },
    remediation: 'Remove these files from the web root, block dotfiles at the web server, and rotate any secrets that were exposed.',
    fixSnippet: () => `# nginx: deny all dotfiles except .well-known\nlocation ~ /\\.(?!well-known) {\n  deny all;\n  return 404;\n}`,
  }),
  domainCheck('dom-clock-sync', {
    title: 'Web server clock synchronised',
    description: 'The HTTP Date header from the site is within 30 seconds of true time, indicating NTP synchronisation.',
    linkedControlIds: ['CI-4'],
    severity: 'medium',
    frameworks: { iso27001: ['A.8.17'] },
    remediation: 'Point every server at the NIC (samay1.nic.in, samay2.nic.in) or NPL (time.nplindia.org) NTP servers, as CERT-In Direction (i) requires, and keep the time service running.',
    fixSnippet: () => `# /etc/chrony/chrony.conf\nserver samay1.nic.in iburst\nserver samay2.nic.in iburst\nserver time.nplindia.org iburst\n\n# then\nsudo systemctl restart chrony && chronyc tracking`,
  }),
];

const GITHUB_SECURITY_CHECK_DEFS: ControlCheckDefinition[] = [
  githubCheck('gh-secret-scanning', {
    title: 'Secret scanning enabled',
    description: 'GitHub scans commits for leaked credentials.',
    linkedControlIds: ['CC6.1', 'CC7.1'],
    severity: 'high',
    frameworks: { soc2: ['CC6.1', 'CC7.1'], iso27001: ['A.8.12'] },
    remediation: 'Repository → Settings → Code security → enable Secret scanning.',
  }),
  githubCheck('gh-push-protection', {
    title: 'Secret push protection enabled',
    description: 'Pushes that contain secrets are blocked before they land.',
    linkedControlIds: ['CC6.1'],
    severity: 'high',
    frameworks: { soc2: ['CC6.1'], iso27001: ['A.8.12'] },
    remediation: 'Repository → Settings → Code security → Secret scanning → enable Push protection.',
  }),
  githubCheck('gh-dependabot-alerts', {
    title: 'Dependabot vulnerability alerts enabled',
    description: 'GitHub alerts on dependencies with known vulnerabilities.',
    linkedControlIds: ['CC7.1'],
    severity: 'high',
    frameworks: { soc2: ['CC7.1'], iso27001: ['A.8.8'] },
    remediation: 'Repository → Settings → Code security → enable Dependabot alerts.',
  }),
  githubCheck('gh-no-critical-vulns', {
    title: 'No open critical/high dependency vulnerabilities',
    description: 'No open Dependabot alerts of critical or high severity.',
    linkedControlIds: ['CC7.1'],
    severity: 'critical',
    frameworks: { soc2: ['CC7.1'], iso27001: ['A.8.8'] },
    remediation: 'Merge the Dependabot security update PRs, or upgrade the affected packages manually.',
  }),
  githubCheck('gh-dependabot-config', {
    title: 'Automated dependency updates configured',
    description: '.github/dependabot.yml keeps dependencies patched automatically.',
    linkedControlIds: ['CC7.1', 'CC8.1'],
    severity: 'medium',
    frameworks: { soc2: ['CC7.1', 'CC8.1'], iso27001: ['A.8.8'] },
    remediation: 'Add .github/dependabot.yml for each package ecosystem in the repository.',
    autoFixPr: true,
  }),
  githubCheck('gh-security-policy', {
    title: 'Security policy (SECURITY.md) published',
    description: 'Documents a private channel for reporting vulnerabilities.',
    linkedControlIds: ['CC2.3'],
    severity: 'low',
    frameworks: { soc2: ['CC2.3'], iso27001: ['A.5.24', 'A.6.8'] },
    remediation: 'Add SECURITY.md with a private reporting contact and response times.',
    autoFixPr: true,
  }),
  githubCheck('gh-codeowners', {
    title: 'CODEOWNERS defined',
    description: 'Every change has an accountable reviewer.',
    linkedControlIds: ['CC8.1'],
    severity: 'medium',
    frameworks: { soc2: ['CC8.1'], iso27001: ['A.8.32', 'A.8.4'] },
    remediation: 'Add .github/CODEOWNERS and enable "Require review from Code Owners".',
    autoFixPr: true,
  }),
  githubCheck('gh-force-push-blocked', {
    title: 'Force pushes blocked on default branch',
    description: 'History on the default branch cannot be rewritten.',
    linkedControlIds: ['CC8.1'],
    severity: 'high',
    frameworks: { soc2: ['CC8.1'], iso27001: ['A.8.32'] },
    remediation: 'Add a branch ruleset with "Block force pushes", or turn off "Allow force pushes" in branch protection.',
  }),
  githubCheck('gh-actions-readonly-token', {
    title: 'GitHub Actions token read-only by default',
    description: 'Workflows get a read-only GITHUB_TOKEN unless they request more.',
    linkedControlIds: ['CC6.1', 'CC8.1'],
    severity: 'medium',
    frameworks: { soc2: ['CC6.1', 'CC8.1'], iso27001: ['A.8.25'] },
    remediation: 'Repository → Settings → Actions → General → Workflow permissions → "Read repository contents".',
  }),
];

/**
 * Indian-regulation references come from the DPDP / CERT-In crosswalk and from
 * CERT-In codes in linkedControlIds, so the labels can't drift from what the
 * database actually records.
 */
function withIndiaRefs(defs: ControlCheckDefinition[]): readonly ControlCheckDefinition[] {
  return defs.map((d) => {
    const codes = [
      ...d.linkedControlIds.filter((c) => c.startsWith('CI-') || c.startsWith('DPDP-')),
      ...crosswalkFor(d.id).map((e) => e.controlCode),
    ];
    const india = Array.from(new Set(codes)).map(indiaLabel);
    return india.length ? { ...d, frameworks: { ...d.frameworks, india } } : d;
  });
}

export const DOMAIN_CHECKS = withIndiaRefs(DOMAIN_CHECK_DEFS);
export const GITHUB_SECURITY_CHECKS = withIndiaRefs(GITHUB_SECURITY_CHECK_DEFS);
