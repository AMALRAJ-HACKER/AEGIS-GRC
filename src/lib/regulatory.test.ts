import { describe, expect, it } from 'vitest';
import {
  INCIDENT_CATEGORIES, boardDetailedReport, certInReport, deadlineState, formatDuration, incidentObligations,
  isAnnexureCategory, nextIncidentDeadline, requestState, stateText,
} from './regulatory';

const detected = '2026-12-17T04:00:00.000Z'; // 09:30 IST
const at = (h: number) => new Date(new Date(detected).getTime() + h * 3600_000);

describe('deadlineState', () => {
  it('counts down and goes overdue at 6 hours', () => {
    expect(deadlineState(true, detected, 6, null, at(5))).toMatchObject({ kind: 'due', msLeft: 3600_000 });
    expect(deadlineState(true, detected, 6, null, at(7))).toMatchObject({ kind: 'overdue', msLate: 3600_000 });
  });
  it('records on-time and late completion', () => {
    expect(deadlineState(true, detected, 6, at(5.9), at(10))).toMatchObject({ kind: 'done', onTime: true });
    expect(deadlineState(true, detected, 6, at(6.1), at(10))).toMatchObject({ kind: 'done', onTime: false });
  });
  it('handles not required and without-delay obligations', () => {
    expect(deadlineState(false, detected, 6, null).kind).toBe('not_required');
    expect(deadlineState(true, detected, null, null).kind).toBe('asap');
  });
});

describe('incident obligations', () => {
  const base = { detected_at: detected, cert_in_reportable: true, personal_data_involved: true };
  it('applies the CERT-In 6h and Board 72h clocks', () => {
    const o = incidentObligations(base, at(10));
    expect(o.certIn.kind).toBe('overdue');
    expect(o.dpbReport).toMatchObject({ kind: 'due', msLeft: 62 * 3600_000 });
    expect(o.dpbIntimation.kind).toBe('asap');
  });
  it('skips DPDP steps when no personal data is involved', () => {
    const o = incidentObligations({ ...base, personal_data_involved: false }, at(1));
    expect(o.dpbReport.kind).toBe('not_required');
    expect(o.principals.kind).toBe('not_required');
  });
  it('picks the most urgent open deadline', () => {
    expect(nextIncidentDeadline(base, at(1))?.label).toBe('CERT-In report');
    expect(nextIncidentDeadline({ ...base, cert_in_reported_at: at(2).toISOString() }, at(3))?.label).toBe('Board report');
  });
});

describe('requests', () => {
  it('tracks due and late completion', () => {
    const r = { received_at: detected, due_at: at(24 * 90).toISOString(), status: 'in_progress' };
    expect(requestState(r, at(24)).kind).toBe('due');
    expect(requestState(r, at(24 * 91)).kind).toBe('overdue');
    expect(requestState({ ...r, status: 'completed', completed_at: at(24 * 95).toISOString() })).toMatchObject({ kind: 'done', onTime: false });
  });
});

describe('formatting', () => {
  it('formats durations', () => {
    expect(formatDuration(40 * 60000)).toBe('40m');
    expect(formatDuration(5 * 3600_000 + 12 * 60000)).toBe('5h 12m');
    expect(formatDuration(52 * 3600_000)).toBe('2d 4h');
    expect(stateText({ kind: 'overdue', dueAt: new Date(), msLate: 3600_000 })).toBe('1h 0m overdue');
  });
});

describe('Annexure I', () => {
  it('lists the 20 CERT-In incident types plus other', () => {
    expect(INCIDENT_CATEGORIES.filter((c) => c.annexure)).toHaveLength(20);
    expect(isAnnexureCategory('data_breach')).toBe(true);
    expect(isAnnexureCategory('other')).toBe(false);
  });
});

describe('report drafts', () => {
  const inc = {
    ...{ detected_at: detected, cert_in_reportable: true, personal_data_involved: true },
    reference: 'INC-2026-0001', title: 'Customer DB exposed', category: 'data_breach', severity: 'critical',
    principals_affected: 1200, description: 'Public snapshot', root_cause: null,
  };
  const org = { name: 'Acme Pvt Ltd', contactName: 'CISO', contactEmail: 'ciso@acme.in' };
  it('fills the CERT-In report with times in IST and the deadline', () => {
    const t = certInReport(inc, org);
    expect(t).toContain('Acme Pvt Ltd');
    expect(t).toContain('Data breach');
    expect(t).toContain('17 Dec 2026, 09:30 IST');
    expect(t).toContain('17 Dec 2026, 15:30 IST');
    expect(t).toContain('~1200 Data Principals');
  });
  it('marks unknown facts instead of inventing them', () => {
    const t = boardDetailedReport(inc, org);
    expect(t).toContain('Investigation ongoing');
    expect(t).toContain('20 Dec 2026, 09:30 IST');
  });
});
