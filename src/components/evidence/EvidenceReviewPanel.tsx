import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle, ShieldCheck } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchMembers, reviewEvidence } from '@/services/api';
import { fmtDate } from '@/lib/format';

export const REVIEWER_ROLES = new Set(['super_admin', 'org_admin', 'grc_analyst', 'auditor']);

/**
 * Approve / reject uploaded evidence. Mirrors the database rule: reviewers are
 * administrators, GRC analysts or auditors other than the uploader (unless
 * nobody else can review, which is then labelled self-reviewed).
 */
export function EvidenceReviewPanel({ item }: { item: any }) {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const role = orgCtx?.role ?? 'staff';
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');

  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => fetchMembers(orgId), enabled: !!orgId });
  const nameOf = (id?: string | null) => {
    const m = (members.data ?? []).find((x: any) => x.user_id === id) as any;
    return m?.profile?.full_name || m?.profile?.email || 'a reviewer';
  };
  const otherReviewers = (members.data ?? []).filter(
    (m: any) => m.user_id !== userId && m.status === 'active' && REVIEWER_ROLES.has(m.role),
  ).length;

  const review = useMutation({
    mutationFn: (decision: 'approved' | 'rejected') => reviewEvidence(item.id, decision, note),
    onSuccess: () => {
      setNote('');
      queryClient.invalidateQueries({ queryKey: ['evidenceItem'] });
      queryClient.invalidateQueries({ queryKey: ['evidence', orgId] });
      queryClient.invalidateQueries({ queryKey: ['controls', orgId] });
      queryClient.invalidateQueries({ queryKey: ['control'] });
      queryClient.invalidateQueries({ queryKey: ['frameworkStats', orgId] });
      queryClient.invalidateQueries({ queryKey: ['pendingEvidence', orgId] });
    },
  });

  const isUploader = item.owner_id === userId;
  const canReviewRole = REVIEWER_ROLES.has(role);
  const blockedAsUploader = isUploader && otherReviewers > 0;
  const status = item.status as string;

  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-navy" />
          <h2 className="text-sm font-semibold text-navy">Review</h2>
        </div>

        {status === 'approved' || status === 'rejected' ? (
          <div className={`rounded-lg border px-3 py-2 text-xs ${status === 'approved' ? 'border-emerald/25 bg-emerald-light text-emerald' : 'border-crimson/25 bg-crimson-light text-crimson'}`}>
            <p className="font-semibold">
              {status === 'approved' ? 'Approved' : 'Rejected'} by {item.reviewed_by ? nameOf(item.reviewed_by) : 'a reviewer'}
              {item.reviewed_at ? ` on ${fmtDate(item.reviewed_at)}` : ''}
              {item.self_reviewed ? ' (self-reviewed: no other reviewer in this workspace)' : ''}
            </p>
            {item.review_note && <p className="mt-1 whitespace-pre-wrap">{item.review_note}</p>}
          </div>
        ) : (
          <p className="text-xs text-ink-secondary">
            Waiting for review. It counts as proof for its controls only after an administrator, GRC analyst or auditor —
            other than the person who uploaded it — approves it.
          </p>
        )}

        {canReviewRole && !blockedAsUploader && status !== 'expired' && (
          <div className="space-y-2 border-t border-line pt-3">
            <Textarea
              label={status === 'pending' ? 'Review note (required to reject)' : 'Change the decision — note'}
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What you checked, e.g. “Matches the Q4 access review export; covers all production systems.”"
            />
            {isUploader && <p className="text-[11px] text-amber-dark">You uploaded this. Nobody else here can review, so it will be marked self-reviewed.</p>}
            {review.isError && <p className="text-xs text-crimson">{(review.error as Error).message}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {status !== 'rejected' && (
                <Button size="sm" variant="secondary" loading={review.isPending && review.variables === 'rejected'} disabled={review.isPending}
                  onClick={() => review.mutate('rejected')}>
                  <XCircle size={14} /> Reject
                </Button>
              )}
              {status !== 'approved' && (
                <Button size="sm" loading={review.isPending && review.variables === 'approved'} disabled={review.isPending}
                  onClick={() => review.mutate('approved')}>
                  <CheckCircle2 size={14} /> Approve
                </Button>
              )}
            </div>
          </div>
        )}
        {canReviewRole && blockedAsUploader && status === 'pending' && (
          <p className="text-[11px] text-ink-muted">You uploaded this, so another reviewer needs to approve it.</p>
        )}
      </CardBody>
    </Card>
  );
}
