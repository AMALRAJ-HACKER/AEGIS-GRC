import { describe, expect, it, vi } from 'vitest';
import {
  collectDomainBrowser,
  collectDomainServer,
  evaluateDomain,
  isPrivateAddress,
  normalizeDomain,
  type DomainPayload,
} from '../../../supabase/functions/_shared/domainAudit';
import {
  buildGitHubFix,
  evaluateGitHubSecurity,
  fetchGitHubSecurityPayload,
  openGitHubFixPr,
  toBase64Utf8,
  type GitHubSecurityPayload,
} from './githubSecurity';
import { CONTROLS_CHECKS, getChecksBySource } from './registry';
import { runChecks } from './evaluator';

const okDns = (over: Partial<DomainPayload['dns']> = {}): DomainPayload['dns'] => ({
  a: { status: 'ok', records: ['93.184.216.34'] },
  spf: { status: 'ok', records: ['v=spf1 include:_spf.google.com -all'] },
  dmarc: { status: 'ok', records: ['v=DMARC1; p=reject; rua=mailto:d@example.com'] },
  dnssec: { status: 'ok', ad: true },
  ...over,
});

const domainPayload = (over: Partial<DomainPayload> = {}): DomainPayload => ({
  provider: 'domain',
  domain: 'example.com',
  collector: 'edge',
  fetchedAt: '2026-12-16T00:00:00Z',
  fetchError: null,
  dns: okDns(),
  https: {
    status: 'ok',
    reachable: true,
    statusCode: 200,
    headers: {
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
      'x-content-type-options': 'nosniff',
    },
    serverDate: 'Wed, 16 Dec 2026 00:00:01 GMT',
    observedAt: '2026-12-16T00:00:00.400Z',
  },
  httpRedirect: { status: 'ok', statusCode: 301, location: 'https://example.com/' },
  securityTxt: { status: 'ok', statusCode: 200, found: true, hasContact: true, expires: '2099-01-01T00:00:00Z' },
  exposedFiles: { status: 'ok', findings: [{ path: '/.git/HEAD', statusCode: 404, exposed: false }, { path: '/.env', statusCode: 404, exposed: false }] },
  ...over,
});

describe('domain input guard', () => {
  it('normalises URLs to hostnames', () => {
    expect(normalizeDomain('https://WWW.Example.com/path?q=1')).toBe('www.example.com');
    expect(normalizeDomain('example.co.in.')).toBe('example.co.in');
  });

  it('rejects IPs, localhost and internal names', () => {
    for (const bad of ['127.0.0.1', 'localhost', 'db.internal', 'printer.local', '[::1]', 'nodot', '-bad-.com', '']) {
      expect(normalizeDomain(bad)).toBeNull();
    }
  });

  it('classifies private and public addresses', () => {
    for (const ip of ['10.0.0.1', '172.20.1.1', '192.168.1.1', '127.0.0.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1']) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
    expect(isPrivateAddress('93.184.216.34')).toBe(false);
    expect(isPrivateAddress('2606:4700::1111')).toBe(false);
  });
});

describe('domain evaluators', () => {
  it('passes a well-configured domain on every check', () => {
    for (const check of getChecksBySource('domain')) {
      expect(check.evaluate(domainPayload()).result, check.id).toBe('pass');
    }
  });

  it('fails weak email authentication', () => {
    const p = domainPayload({ dns: okDns({ spf: { status: 'ok', records: ['v=spf1 +all'] }, dmarc: { status: 'ok', records: ['v=DMARC1; p=none'] } }) });
    expect(evaluateDomain('dom-spf', p).result).toBe('fail');
    expect(evaluateDomain('dom-dmarc', p).reason).toMatch(/p=none/);
    const two = domainPayload({ dns: okDns({ spf: { status: 'ok', records: ['v=spf1 -all', 'v=spf1 ~all'] } }) });
    expect(evaluateDomain('dom-spf', two).reason).toMatch(/exactly one/);
  });

  it('fails short HSTS and missing headers, listing what is missing', () => {
    const p = domainPayload({ https: { status: 'ok', reachable: true, headers: { 'strict-transport-security': 'max-age=300' } } });
    expect(evaluateDomain('dom-hsts', p).result).toBe('fail');
    const h = evaluateDomain('dom-security-headers', p);
    expect(h.result).toBe('fail');
    expect(h.reason).toMatch(/Content-Security-Policy/);
  });

  it('flags exposed .git as a failure', () => {
    const p = domainPayload({ exposedFiles: { status: 'ok', findings: [{ path: '/.git/HEAD', statusCode: 200, exposed: true }] } });
    expect(evaluateDomain('dom-no-exposed-files', p)).toMatchObject({ result: 'fail' });
  });

  it('never passes when data is skipped, errored or missing', () => {
    const skipped = domainPayload({ securityTxt: { status: 'skipped', error: 'browser' }, exposedFiles: { status: 'error', error: 'timeout' } });
    expect(evaluateDomain('dom-security-txt', skipped).result).toBe('unknown');
    expect(evaluateDomain('dom-no-exposed-files', skipped).result).toBe('unknown');
    expect(evaluateDomain('dom-https-valid', { provider: 'domain', fetchError: { message: 'x' } }).result).toBe('unknown');
    expect(evaluateDomain('dom-hsts', null).result).toBe('unknown');
  });

  it('treats an expired security.txt as failing', () => {
    const p = domainPayload({ securityTxt: { status: 'ok', found: true, hasContact: true, expires: '2020-01-01T00:00:00Z' } });
    expect(evaluateDomain('dom-security-txt', p).result).toBe('fail');
  });
});

describe('domain collectors', () => {
  const dohResponse = (answers: { type: number; data: string }[], ad = false) =>
    new Response(JSON.stringify({ Status: 0, AD: ad, Answer: answers }), { status: 200 });

  it('browser collector gathers DNS and marks header checks as skipped', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('type=A&') || url.endsWith('type=A')) return dohResponse([{ type: 1, data: '93.184.216.34' }]);
      if (url.includes('_dmarc')) return dohResponse([{ type: 16, data: '"v=DMARC1; p=reject"' }]);
      if (url.includes('type=TXT')) return dohResponse([{ type: 16, data: '"v=spf1 -all"' }, { type: 16, data: '"google-site-verification=x"' }]);
      if (url.includes('type=SOA')) return dohResponse([], true);
      if (url.includes('cloudflare-dns')) return dohResponse([]);
      return new Response('', { status: 200 });
    }) as unknown as typeof fetch;
    const p = await collectDomainBrowser('https://example.com', fetchImpl);
    expect(p.dns.spf.records).toEqual(['v=spf1 -all']);
    expect(p.dns.dnssec.ad).toBe(true);
    expect(p.https.reachable).toBe(true);
    expect(evaluateDomain('dom-security-headers', p).result).toBe('unknown');
    expect(evaluateDomain('dom-spf', p).result).toBe('pass');
  });

  it('server collector refuses domains that resolve to private addresses', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('cloudflare-dns') && /type=A(&|$)/.test(url)) return dohResponse([{ type: 1, data: '10.0.0.5' }]);
      if (url.includes('cloudflare-dns')) return dohResponse([]);
      throw new Error('must not fetch the target');
    }) as unknown as typeof fetch;
    const p = await collectDomainServer('evil.example.org', fetchImpl);
    expect(p.fetchError?.message).toMatch(/private/);
    expect(fetchImpl).not.toHaveBeenCalledWith(expect.stringContaining('https://evil.example.org'), expect.anything());
  });
});

const ghPayload = (over: Partial<GitHubSecurityPayload> = {}): GitHubSecurityPayload => ({
  provider: 'github_security',
  owner: 'acme',
  repo: 'api',
  fetchedAt: '2026-12-16T00:00:00Z',
  repoMeta: { full_name: 'acme/api', default_branch: 'main', private: true, is_admin: true },
  securityAndAnalysis: { secret_scanning: 'enabled', secret_scanning_push_protection: 'enabled', dependabot_security_updates: 'enabled' },
  vulnerabilityAlerts: { statusCode: 204, enabled: true },
  dependabotAlerts: { statusCode: 200, openCriticalHigh: 0 },
  files: { statusCode: 200, root: ['package.json', 'SECURITY.md', 'Dockerfile'], github: ['dependabot.yml', 'CODEOWNERS'], docs: [], workflows: true },
  branchProtection: { statusCode: 200, allow_force_pushes: false },
  branchRules: { statusCode: 200, types: [] },
  workflowPermissions: { statusCode: 200, default_workflow_permissions: 'read' },
  ...over,
});

describe('GitHub security evaluators', () => {
  it('passes a hardened repository on every check', () => {
    for (const check of getChecksBySource('github_security')) {
      expect(check.evaluate(ghPayload()).result, check.id).toBe('pass');
    }
  });

  it('fails missing files and risky settings', () => {
    const p = ghPayload({
      securityAndAnalysis: { secret_scanning: 'disabled', secret_scanning_push_protection: 'disabled' },
      dependabotAlerts: { statusCode: 200, openCriticalHigh: 3 },
      files: { statusCode: 200, root: ['package.json'], github: [], docs: [], workflows: false },
      branchProtection: { statusCode: 200, allow_force_pushes: true },
      workflowPermissions: { statusCode: 200, default_workflow_permissions: 'write' },
    });
    for (const id of ['gh-secret-scanning', 'gh-push-protection', 'gh-no-critical-vulns', 'gh-dependabot-config', 'gh-security-policy', 'gh-codeowners', 'gh-force-push-blocked', 'gh-actions-readonly-token'] as const) {
      expect(evaluateGitHubSecurity(id, p).result, id).toBe('fail');
    }
  });

  it('returns unknown, not fail, when a non-admin token hides settings', () => {
    const p = ghPayload({
      repoMeta: { full_name: 'acme/api', default_branch: 'main', private: false, is_admin: false },
      securityAndAnalysis: null,
      vulnerabilityAlerts: { statusCode: 404, enabled: false },
      dependabotAlerts: { statusCode: 403, error: 'Forbidden' },
      branchProtection: { statusCode: 404, error: 'Not Found' },
      workflowPermissions: { statusCode: 403, error: 'Forbidden' },
    });
    for (const id of ['gh-secret-scanning', 'gh-dependabot-alerts', 'gh-no-critical-vulns', 'gh-force-push-blocked', 'gh-actions-readonly-token'] as const) {
      expect(evaluateGitHubSecurity(id, p).result, id).toBe('unknown');
    }
  });

  it('accepts a ruleset that blocks force pushes', () => {
    const p = ghPayload({ branchProtection: { statusCode: 404 }, branchRules: { statusCode: 200, types: ['non_fast_forward'] } });
    expect(evaluateGitHubSecurity('gh-force-push-blocked', p).result).toBe('pass');
  });

  it('makes only 5 requests without a token (60/hour anonymous budget)', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith('/repos/acme/api')) return new Response(JSON.stringify({ default_branch: 'main' }), { status: 200 });
      if (url.endsWith('/contents/.github')) return new Response(JSON.stringify([{ name: 'workflows' }, { name: 'CODEOWNERS' }]), { status: 200 });
      return new Response(JSON.stringify([]), { status: 200 });
    }) as unknown as typeof fetch;
    const p = await fetchGitHubSecurityPayload({ owner: 'acme', repo: 'api', fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    expect(p.files?.workflows).toBe(true);
    expect(evaluateGitHubSecurity('gh-codeowners', p).result).toBe('pass');
    expect(evaluateGitHubSecurity('gh-actions-readonly-token', p).result).toBe('unknown');
  });

  it('explains the rate limit and when it resets', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ message: 'API rate limit exceeded for 1.2.3.4.' }), {
      status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1798000000' },
    })) as unknown as typeof fetch;
    const p = await fetchGitHubSecurityPayload({ owner: 'acme', repo: 'api', fetchImpl });
    expect(p.fetchError?.message).toMatch(/60 requests per hour/);
    expect(p.fetchError?.message).toMatch(/resets at/);
    const withToken = await fetchGitHubSecurityPayload({ owner: 'acme', repo: 'api', token: 't', fetchImpl });
    expect(withToken.fetchError?.message).toMatch(/for this token/);
  });

  it('collector never puts the token in the payload', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith('/repos/acme/api')) return new Response(JSON.stringify({ full_name: 'acme/api', default_branch: 'main', private: true, permissions: { admin: true } }), { status: 200 });
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }) as unknown as typeof fetch;
    const payload = await fetchGitHubSecurityPayload({ owner: 'acme', repo: 'api', token: 'ghp_SECRET123', fetchImpl });
    expect(JSON.stringify(payload)).not.toContain('ghp_SECRET123');
    expect(payload.repoMeta?.is_admin).toBe(true);
  });
});

describe('Fix with PR', () => {
  it('builds a dependabot.yml for detected ecosystems', () => {
    const fix = buildGitHubFix('gh-dependabot-config', ghPayload({ files: { statusCode: 200, root: ['package.json', 'go.mod', 'Dockerfile'], github: [], docs: [], workflows: true } }));
    expect(fix?.path).toBe('.github/dependabot.yml');
    for (const eco of ['npm', 'gomod', 'docker', 'github-actions']) expect(fix?.content).toContain(`"${eco}"`);
  });

  it('base64-encodes UTF-8 exactly like Node', () => {
    for (const t of ['', 'a', 'ab', 'abc', '# Policy — ✓ café']) expect(toBase64Utf8(t)).toBe(Buffer.from(t, 'utf8').toString('base64'));
  });

  it('uses the given contact email and code owners', () => {
    expect(buildGitHubFix('gh-security-policy', ghPayload(), { contactEmail: 'sec@acme.io' })?.content).toContain('sec@acme.io');
    expect(buildGitHubFix('gh-codeowners', ghPayload(), { owners: 'acme/security, alice' })?.content).toContain('* @acme/security @alice');
    expect(buildGitHubFix('gh-secret-scanning', ghPayload())).toBeNull();
  });

  it('creates branch, commits the file and opens the PR in order', async () => {
    const calls: { url: string; method: string; body?: any }[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : undefined });
      if (url.includes('/git/ref/heads/main')) return new Response(JSON.stringify({ object: { sha: 'abc123' } }), { status: 200 });
      if (url.endsWith('/pulls')) return new Response(JSON.stringify({ html_url: 'https://github.com/acme/api/pull/7', number: 7 }), { status: 201 });
      return new Response(JSON.stringify({}), { status: 201 });
    }) as unknown as typeof fetch;
    const fix = buildGitHubFix('gh-security-policy', ghPayload())!;
    const pr = await openGitHubFixPr({ owner: 'acme', repo: 'api', token: 't', baseBranch: 'main', checkId: 'gh-security-policy', fix, fetchImpl });
    expect(pr).toEqual({ url: 'https://github.com/acme/api/pull/7', number: 7 });
    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST', 'PUT', 'POST']);
    expect(calls[1].body.sha).toBe('abc123');
    expect(calls[2].url).toContain('/contents/SECURITY.md');
    expect(Buffer.from(calls[2].body.content, 'base64').toString('utf8')).toContain('# Security Policy');
    expect(calls[3].body).toMatchObject({ base: 'main', head: calls[1].body.ref.replace('refs/heads/', '') });
  });

  it('surfaces GitHub errors without leaking the token', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ message: 'Bad credentials ghp_LEAK' }), { status: 401 })) as unknown as typeof fetch;
    const fix = buildGitHubFix('gh-codeowners', ghPayload())!;
    await expect(openGitHubFixPr({ owner: 'acme', repo: 'api', token: 'ghp_LEAK', baseBranch: 'main', checkId: 'gh-codeowners', fix, fetchImpl }))
      .rejects.toThrow(/401.*\[REDACTED\]/);
  });
});

describe('registry integration', () => {
  it('has unique ids and frameworks metadata for every new check', () => {
    const ids = CONTROLS_CHECKS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const fresh = CONTROLS_CHECKS.filter((c) => c.source === 'domain' || c.source === 'github_security');
    expect(fresh).toHaveLength(19);
    for (const c of fresh) {
      // Persisted codes are the SOC 2 references plus any CERT-In control linked directly (dom-clock-sync → CI-4).
      const certIn = c.linkedControlIds.filter((code) => code.startsWith('CI-'));
      if (!certIn.length) expect(c.frameworks?.soc2?.length, c.id).toBeGreaterThan(0);
      expect(c.frameworks?.iso27001?.length, c.id).toBeGreaterThan(0);
      expect(c.severity, c.id).toBeTruthy();
      expect([...c.linkedControlIds].sort(), c.id).toEqual([...(c.frameworks?.soc2 ?? []), ...certIn].sort());
    }
  });

  it('runChecks produces one hashed evidence record and a row per check-control pair', () => {
    const out = runChecks({ organizationId: 'org-1', source: 'domain', accountRepoId: 'example.com', rawPayload: domainPayload() });
    expect(out.evidence.sha256_hash).toMatch(/^[0-9a-f]{64}$/);
    const expected = getChecksBySource('domain').reduce((n, c) => n + c.linkedControlIds.length, 0);
    expect(out.results).toHaveLength(expected);
    expect(out.results.every((r) => r.result === 'pass')).toBe(true);
  });
});

describe('target normalisation (client and server agree)', async () => {
  const { normalizeTarget } = await import('../../services/automatedChecks');
  it('normalises domains and repositories', () => {
    expect(normalizeTarget('domain', 'https://Shop.Example.com/x')).toBe('shop.example.com');
    expect(normalizeTarget('github_security', 'https://github.com/acme/api.git')).toBe('acme/api');
    expect(normalizeTarget('github_security', 'acme/api/')).toBe('acme/api');
    expect(normalizeTarget('github_security', 'not a repo')).toBeNull();
    expect(normalizeTarget('domain', '10.0.0.1')).toBeNull();
  });
});
