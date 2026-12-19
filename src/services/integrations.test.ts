import { describe, it, expect, vi, beforeEach } from 'vitest';

const { uploadEvidence, from } = vi.hoisted(() => ({
  uploadEvidence: vi.fn(async () => ({ id: 'ev-9', status: 'pending' })),
  from: vi.fn(),
}));
vi.mock('@/services/api', () => ({ uploadEvidence }));
vi.mock('@/lib/supabase', () => ({ supabase: { from, functions: { invoke: vi.fn() } } }));

import { submitAwsSnapshotForReview } from './integrations';

describe('submitAwsSnapshotForReview (pasted config is manual evidence)', () => {
  beforeEach(() => { uploadEvidence.mockClear(); from.mockClear(); });

  it('stores the snapshot as a manual evidence file for review, not as check results', async () => {
    const res = await submitAwsSnapshotForReview('org-1', 'user-1', { accountId: '123456789012', iam: {} });
    expect(res.kind).toBe('submitted_for_review');
    expect(res.evidenceId).toBe('ev-9');
    expect(uploadEvidence).toHaveBeenCalledTimes(1);
    const [orgId, userId, file, meta] = uploadEvidence.mock.calls[0] as any[];
    expect([orgId, userId]).toEqual(['org-1', 'user-1']);
    expect(file.mimeType).toBe('text/plain');
    expect(file.name).toMatch(/^aws-snapshot-123456789012-\d{4}-\d{2}-\d{2}\.json$/);
    expect(meta.description).toMatch(/reviewer must approve/);
    expect(from).not.toHaveBeenCalled(); // no direct evidence/check_results writes
  });

  it('rejects anything that is not a JSON object', async () => {
    await expect(submitAwsSnapshotForReview('org-1', 'user-1', [1, 2])).rejects.toThrow(/valid AWS snapshot/);
    await expect(submitAwsSnapshotForReview('org-1', 'user-1', null)).rejects.toThrow(/valid AWS snapshot/);
    expect(uploadEvidence).not.toHaveBeenCalled();
  });
});
