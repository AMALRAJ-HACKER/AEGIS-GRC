import { describe, it, expect, vi, beforeEach } from 'vitest';

// Any table write from the browser during a scan is a defect (OpenSpec: evidence-integrity).
const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from, functions: { invoke: vi.fn() } },
}));

import { runComplianceCheckScan, ScanUnavailableError } from './checkEngine';

const params = {
  organizationId: 'org-1',
  userId: 'user-1',
  source: 'github' as const,
  github: { owner: 'acme', repo: 'api', token: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789' },
};

describe('runComplianceCheckScan (server-only)', () => {
  beforeEach(() => from.mockClear());

  it('fails with an actionable error and writes nothing when the server errors', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: null, error: new Error('FunctionsFetchError: 503') });
    await expect(runComplianceCheckScan(params, invoke as any)).rejects.toBeInstanceOf(ScanUnavailableError);
    await expect(runComplianceCheckScan(params, invoke as any)).rejects.toThrow(/Nothing was recorded/);
    expect(from).not.toHaveBeenCalled();
  });

  it('fails and writes nothing when the network call throws', async () => {
    const invoke = vi.fn().mockRejectedValue(new Error('network down'));
    await expect(runComplianceCheckScan(params, invoke as any)).rejects.toThrow(/network down/);
    expect(from).not.toHaveBeenCalled();
  });

  it('never echoes a GitHub token in the error', async () => {
    const invoke = vi.fn().mockResolvedValue({
      data: { error: 'bad credentials for ghp_abcdefghijklmnopqrstuvwxyz0123456789' },
      error: null,
    });
    await expect(runComplianceCheckScan(params, invoke as any)).rejects.not.toThrow(/ghp_abcdefghij/);
  });

  it('rejects an incomplete server response instead of inventing results', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
    await expect(runComplianceCheckScan(params, invoke as any)).rejects.toThrow(/incomplete response/);
    expect(from).not.toHaveBeenCalled();
  });

  it('returns the server-recorded evidence and results', async () => {
    const evidence = { id: 'ev-1', source: 'github', account_repo_id: 'acme/api' };
    const results = [{ check_id: 'gh-1', result: 'pass' }];
    const invoke = vi.fn().mockResolvedValue({ data: { evidence, results }, error: null });
    const res = await runComplianceCheckScan(params, invoke as any);
    expect(res).toEqual({ evidence, results, sourceMode: 'edge' });
    expect(invoke).toHaveBeenCalledWith('run-compliance-checks', expect.objectContaining({
      body: expect.not.objectContaining({ aws_snapshot: expect.anything() }),
    }));
    expect(from).not.toHaveBeenCalled();
  });
});
