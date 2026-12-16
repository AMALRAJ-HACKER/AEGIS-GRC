import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateDomain } from '../../../supabase/functions/_shared/domainAudit';
import { CHECK_CROSSWALK, indiaLabel } from './crosswalk';
import { DOMAIN_CHECKS, GITHUB_SECURITY_CHECKS } from './catalog';
import { CONTROLS_CHECKS, getChecksForControl } from './registry';

const sql = readFileSync(resolve(__dirname, '../../../supabase/migrations/0024_dpdp_certin_automation.sql'), 'utf8');

function sqlCrosswalk() {
  const block = sql.slice(sql.indexOf('insert into public.check_control_crosswalk'), sql.indexOf('on conflict (check_id, control_code)'));
  return [...block.matchAll(/\('([^']+)',\s*'([^']+)',\s*'((?:[^']|'')+)'\)/g)].map((m) => ({
    checkId: m[1], controlCode: m[2], rationale: m[3].replace(/''/g, "'"),
  }));
}

describe('DPDP / CERT-In crosswalk', () => {
  it('matches migration 0024 exactly', () => {
    const key = (e: { checkId: string; controlCode: string; rationale: string }) => `${e.checkId}|${e.controlCode}|${e.rationale}`;
    expect(sqlCrosswalk().map(key).sort()).toEqual(CHECK_CROSSWALK.map(key).sort());
  });

  it('only references registered checks', () => {
    const ids = new Set(CONTROLS_CHECKS.map((c) => c.id));
    CHECK_CROSSWALK.forEach((e) => expect(ids.has(e.checkId), e.checkId).toBe(true));
  });

  it('surfaces crosswalk and direct checks on DPDP and CERT-In controls', () => {
    expect(getChecksForControl('DPDP-S8(5)').map((c) => c.id)).toContain('dom-https-valid');
    expect(getChecksForControl('CI-2').map((c) => c.id)).toContain('aws-cloudtrail-enabled');
    expect(getChecksForControl('CI-4').map((c) => c.id)).toEqual(['dom-clock-sync']);
  });

  it('labels Indian references from the crosswalk', () => {
    expect(indiaLabel('DPDP-S8(5)')).toBe('DPDP s.8(5)');
    expect(indiaLabel('CI-4')).toBe('CERT-In CI-4');
    expect(DOMAIN_CHECKS.find((c) => c.id === 'dom-https-valid')?.frameworks?.india).toEqual(['DPDP s.8(5)']);
    expect(DOMAIN_CHECKS.find((c) => c.id === 'dom-clock-sync')?.frameworks?.india).toEqual(['CERT-In CI-4']);
    expect(GITHUB_SECURITY_CHECKS.find((c) => c.id === 'gh-codeowners')?.frameworks?.india).toBeUndefined();
  });

  it('registers dom-clock-sync in the migration with its CERT-In link', () => {
    expect(sql).toMatch(/'dom-clock-sync', 1, 'domain'[\s\S]*array\['CI-4'\]/);
  });
});

describe('dom-clock-sync evaluator', () => {
  const payload = (serverDate: string | null, observedAt: string, reachable = true) => ({
    provider: 'domain', domain: 'example.com', collector: 'edge', fetchedAt: observedAt,
    dns: {}, https: { status: 'ok', reachable, serverDate, observedAt },
  });
  const t = '2026-12-17T10:00:00.000Z';

  it('passes within 30 seconds', () => {
    expect(evaluateDomain('dom-clock-sync', payload('Thu, 17 Dec 2026 10:00:20 GMT', t)).result).toBe('pass');
  });
  it('fails beyond 30 seconds and says which way', () => {
    const d = evaluateDomain('dom-clock-sync', payload('Thu, 17 Dec 2026 09:58:00 GMT', t));
    expect(d.result).toBe('fail');
    expect(d.reason).toMatch(/120 s behind/);
  });
  it('is unknown without a Date header or when unreachable', () => {
    expect(evaluateDomain('dom-clock-sync', payload(null, t)).result).toBe('unknown');
    expect(evaluateDomain('dom-clock-sync', payload('Thu, 17 Dec 2026 10:00:00 GMT', t, false)).result).toBe('unknown');
  });
  it('is unknown in browser mode, where headers are not readable', () => {
    const p = { provider: 'domain', domain: 'example.com', collector: 'browser', fetchedAt: t, dns: {}, https: { status: 'skipped', error: 'no headers' } };
    expect(evaluateDomain('dom-clock-sync', p).result).toBe('unknown');
  });
});
