import { describe, expect, it } from 'vitest';
import { controlReadiness, isEvidenceCurrent, summarizeReadiness } from './readiness';

const today = new Date('2026-12-17T10:00:00');

describe('isEvidenceCurrent', () => {
  it('accepts pending and approved evidence without expiry', () => {
    expect(isEvidenceCurrent({ status: 'pending' }, today)).toBe(true);
    expect(isEvidenceCurrent({ status: 'approved', expiry_date: null }, today)).toBe(true);
  });
  it('rejects rejected, expired and past-expiry evidence', () => {
    expect(isEvidenceCurrent({ status: 'rejected' }, today)).toBe(false);
    expect(isEvidenceCurrent({ status: 'expired' }, today)).toBe(false);
    expect(isEvidenceCurrent({ status: 'approved', expiry_date: '2026-12-16' }, today)).toBe(false);
  });
  it('treats the expiry day itself as still valid', () => {
    expect(isEvidenceCurrent({ status: 'approved', expiry_date: '2026-12-17' }, today)).toBe(true);
  });
});

describe('controlReadiness', () => {
  it('needs proof before an implemented control is verified', () => {
    expect(controlReadiness({ status: 'implemented', evidence: [] }, today)).toBe('needs_evidence');
    expect(controlReadiness({ status: 'implemented', evidence: [{ status: 'rejected' }] }, today)).toBe('needs_evidence');
    expect(controlReadiness({ status: 'implemented', evidence: [{ status: 'approved' }] }, today)).toBe('verified');
    expect(controlReadiness({ status: 'implemented', automatedStatus: 'passing', evidence: [] }, today)).toBe('verified');
  });
  it('waits for a reviewer before uploaded evidence counts', () => {
    expect(controlReadiness({ status: 'implemented', evidence: [{ status: 'pending' }] }, today)).toBe('awaiting_review');
    expect(controlReadiness({ status: 'implemented', evidence: [{ status: 'pending' }, { status: 'approved' }] }, today)).toBe('verified');
    expect(controlReadiness({ status: 'implemented', evidence: [{ status: 'approved', expiry_date: '2026-01-01' }, { status: 'pending' }] }, today)).toBe('awaiting_review');
    expect(controlReadiness({ status: 'implemented', automatedStatus: 'passing', automationCoverage: 'partial', evidence: [{ status: 'pending' }] }, today)).toBe('awaiting_review');
  });

  it('does not treat passing checks as proof for partial-coverage controls', () => {
    expect(controlReadiness({ status: 'implemented', automatedStatus: 'passing', automationCoverage: 'partial', evidence: [] }, today)).toBe('needs_evidence');
    expect(controlReadiness({ status: 'implemented', automatedStatus: 'passing', automationCoverage: 'partial', evidence: [{ status: 'approved' }] }, today)).toBe('verified');
  });
  it('flags failing automation even when marked implemented', () => {
    expect(controlReadiness({ status: 'implemented', automatedStatus: 'failing', evidence: [{ status: 'approved' }] }, today)).toBe('failing');
    expect(controlReadiness({ status: 'non_compliant', evidence: [] }, today)).toBe('failing');
  });
  it('keeps not applicable separate', () => {
    expect(controlReadiness({ status: 'not_applicable', automatedStatus: 'failing', evidence: [] }, today)).toBe('not_applicable');
  });
});

describe('summarizeReadiness', () => {
  it('scores verified over applicable controls only', () => {
    const s = summarizeReadiness([
      { status: 'implemented', evidence: [{ status: 'approved' }] },
      { status: 'implemented', evidence: [] },
      { status: 'not_started', evidence: [] },
      { status: 'not_applicable', evidence: [] },
    ], today);
    expect(s).toMatchObject({ total: 4, applicable: 3, verified: 1, needsEvidence: 1, notStarted: 1, notApplicable: 1, score: 33 });
  });
  it('returns 0 when nothing is applicable', () => {
    expect(summarizeReadiness([{ status: 'not_applicable', evidence: [] }], today).score).toBe(0);
  });
});
