import { describe, expect, it } from 'vitest';
import { buildAuditReport, buildAuditReportCsv, buildAuditReportHtml, type ReportControlInput } from './auditReport';

const now = new Date('2026-12-17T06:00:00.000Z');
const ctl = (code: string, over: Partial<ReportControlInput> = {}): ReportControlInput => ({
  assessmentId: `a-${code}`, controlId: `c-${code}`, controlCode: code, title: `Control ${code}`, category: 'Security',
  status: 'implemented', readiness: 'verified', ownerName: 'Priya', reviewFrequency: 'annual', updatedAt: '2026-12-01T00:00:00Z',
  naReason: null, notes: null, evidenceGuidance: null, automationCoverage: null, ...over,
});

function sample() {
  return buildAuditReport({
    organizationName: 'Acme Pvt Ltd',
    framework: { id: 'f', name: 'DPDP Act 2023', version: '2025', slug: 'dpdp-act', supportLevel: 'core' },
    generatedBy: 'Priya',
    generatedAt: now,
    controls: [
      ctl('DPDP-S10'),
      ctl('DPDP-S2', { readiness: 'needs_evidence' }),
      ctl('DPDP-S8(5)', { readiness: 'failing', status: 'needs_review', automationCoverage: 'partial' }),
      ctl('DPDP-S9', { readiness: 'not_applicable', status: 'not_applicable', naReason: 'We do not process children’s data.' }),
      ctl('DPDP-S4', { readiness: 'not_started', status: 'not_started', ownerName: null }),
    ],
    evidenceByAssessment: new Map([
      ['a-DPDP-S10', [{ id: 'e1', title: 'Privacy notice', status: 'approved', expiry_date: '2026-12-31', created_at: '2026-11-01T00:00:00Z', source: 'manual', sha256_hash: 'ab'.repeat(32), captured_at: null }]],
      ['a-DPDP-S2', [{ id: 'e2', title: 'Old policy', status: 'pending', expiry_date: '2025-01-01', created_at: '2024-01-01T00:00:00Z', source: 'manual', sha256_hash: null, captured_at: null }]],
    ]),
    checkResults: [
      { check_id: 'dom-hsts', control_code: 'DPDP-S8(5)', result: 'pass', evaluated_at: '2026-12-10T00:00:00Z', check: { title: 'HSTS' } },
      { check_id: 'dom-hsts', control_code: 'DPDP-S8(5)', result: 'fail', evaluated_at: '2026-12-16T00:00:00Z', reason: 'No header', check: { title: 'HSTS' }, evidence: { account_repo_id: 'acme.in' } },
    ],
    scope: { questions: [{ key: 'children', question: 'Do you process children’s data?' }], answers: { children: false }, answeredAt: '2026-12-01T00:00:00Z' },
    incidents: [
      { detected_at: '2026-12-01T00:00:00Z', status: 'closed', cert_in_reportable: true, cert_in_reported_at: '2026-12-01T05:00:00Z', personal_data_involved: true, dpb_intimated_at: '2026-12-01T06:00:00Z', dpb_report_submitted_at: '2026-12-05T00:00:00Z', principals_notified_at: '2026-12-02T00:00:00Z' },
      { detected_at: '2026-12-10T00:00:00Z', status: 'open', cert_in_reportable: true, cert_in_reported_at: null, personal_data_involved: false, dpb_intimated_at: null, dpb_report_submitted_at: null, principals_notified_at: null },
    ],
    privacyRequests: [
      { request_type: 'erasure', status: 'completed', received_at: '2026-10-01T00:00:00Z', due_at: '2026-12-30T00:00:00Z', completed_at: '2026-10-05T00:00:00Z' },
      { request_type: 'access', status: 'in_progress', received_at: '2026-08-01T00:00:00Z', due_at: '2026-11-01T00:00:00Z', completed_at: null },
    ],
  });
}

describe('buildAuditReport', () => {
  const r = sample();

  it('scores verified over applicable and excludes not applicable', () => {
    expect(r.summary).toMatchObject({ total: 5, applicable: 4, verified: 1, failing: 1, needsEvidence: 1, notStarted: 1, notApplicable: 1, score: 25 });
  });

  it('orders controls by natural code', () => {
    expect(r.controls.map((c) => c.code)).toEqual(['DPDP-S2', 'DPDP-S4', 'DPDP-S8(5)', 'DPDP-S9', 'DPDP-S10']);
  });

  it('uses only the latest result per check', () => {
    const c = r.controls.find((x) => x.code === 'DPDP-S8(5)')!;
    expect(c.checks).toHaveLength(1);
    expect(c.checks[0]).toMatchObject({ result: 'fail', target: 'acme.in' });
  });

  it('lists gaps, most serious first', () => {
    expect(r.exceptions[0].severity).toBe('high');
    const issues = r.exceptions.map((e) => `${e.code}: ${e.issue}`);
    expect(issues).toContain('DPDP-S8(5): Automated check failing: HSTS (acme.in)');
    expect(issues).toContain('DPDP-S2: Marked implemented, but all linked evidence is rejected or expired.');
    expect(issues).toContain('DPDP-S4: No owner assigned.');
    expect(issues.some((i) => i.startsWith('DPDP-S10: Evidence expires within 30 days'))).toBe(true);
    expect(issues.some((i) => i.startsWith('DPDP-S9'))).toBe(false);
  });

  it('marks stale evidence as not current', () => {
    expect(r.controls.find((x) => x.code === 'DPDP-S2')!.evidence[0].current).toBe(false);
    expect(r.summary).toMatchObject({ evidenceItems: 2, currentEvidence: 1, expiringSoon: 1 });
  });

  it('summarises the India registers', () => {
    expect(r.registers?.incidents).toMatchObject({ total: 2, certInOnTime: 1, certInOutstanding: 1, personalDataBreaches: 1, boardReportLate: 1 });
    expect(r.registers?.requests).toMatchObject({ total: 2, overdue: 1, closed: 1, closedOnTime: 1 });
  });
});

describe('rendering', () => {
  const r = sample();

  it('renders HTML with the self-assessment note, scope reason and fingerprint', () => {
    const html = buildAuditReportHtml(r, 'f'.repeat(64));
    expect(html).toContain('not an audit opinion');
    expect(html).toContain('We do not process children’s data.');
    expect(html).toContain('f'.repeat(64));
    expect(html).toContain('Regulatory registers');
  });

  it('escapes user text and strips credentials', () => {
    const evil = buildAuditReport({
      organizationName: '<script>alert(1)</script>', framework: { id: 'f', name: 'SOC 2' }, generatedBy: 'x', generatedAt: now,
      controls: [ctl('CC1.1', { notes: 'password=hunter2 <img src=x onerror=alert(1)>' })],
      evidenceByAssessment: new Map(), checkResults: [],
    });
    const html = buildAuditReportHtml(evil, 'x');
    expect(html).not.toContain('<script>alert(1)');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('hunter2');
  });

  it('writes a CSV matrix that neutralises formulas', () => {
    const r2 = buildAuditReport({
      organizationName: 'A', framework: { id: 'f', name: 'SOC 2' }, generatedBy: 'x', generatedAt: now,
      controls: [ctl('CC1.1', { notes: '=HYPERLINK("http://evil")' })], evidenceByAssessment: new Map(), checkResults: [],
    });
    const csv = buildAuditReportCsv(r2);
    expect(csv.split('\r\n')[1]).toMatch(/^control,title/);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(buildAuditReportCsv(r).split('\r\n')).toHaveLength(2 + 5);
  });
});

describe('review workflow in the report', () => {
  const r = buildAuditReport({
    organizationName: 'A', framework: { id: 'f', name: 'SOC 2' }, generatedBy: 'x', generatedAt: now,
    controls: [
      ctl('CC6.1', { readiness: 'awaiting_review' }),
      ctl('CC6.2', { nextReviewDue: '2026-12-01', lastReviewedAt: '2025-12-01T00:00:00Z' }),
      ctl('CC6.3', { nextReviewDue: '2027-03-01' }),
    ],
    evidenceByAssessment: new Map([
      ['a-CC6.2', [{ id: 'e', title: 'Access review', status: 'approved', expiry_date: null, created_at: '2026-11-01T00:00:00Z', source: 'manual', sha256_hash: null, file_sha256: 'e'.repeat(64), captured_at: null, reviewed_at: '2026-11-02T00:00:00Z', reviewer_name: 'Bala', self_reviewed: true }]],
    ]),
    checkResults: [],
  });

  it('counts evidence awaiting review and overdue reviews as open items', () => {
    expect(r.summary).toMatchObject({ awaitingReview: 1, reviewsOverdue: 1 });
    const issues = r.exceptions.map((e) => `${e.code}: ${e.issue}`);
    expect(issues).toContain('CC6.1: Evidence is linked but has not been approved by a reviewer.');
    expect(issues).toContain('CC6.2: Periodic review overdue since 2026-12-01.');
    expect(issues.some((i) => i.startsWith('CC6.3: Periodic'))).toBe(false);
  });

  it('shows who reviewed uploaded evidence and the file fingerprint', () => {
    const ev = r.controls.find((c) => c.code === 'CC6.2')!.evidence[0];
    expect(ev).toMatchObject({ reviewedBy: 'Bala', selfReviewed: true, sha256: 'e'.repeat(64) });
    expect(buildAuditReportHtml(r, 'x')).toContain('reviewed by Bala');
    expect(buildAuditReportHtml(r, 'x')).toContain('(self-reviewed)');
  });
});
