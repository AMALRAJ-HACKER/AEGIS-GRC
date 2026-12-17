import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchControlReviews, recordControlReview, type ControlRow } from '@/services/api';
import { REVIEW_FREQUENCY_LABEL } from '@/lib/readiness';
import { fmtDate } from '@/lib/format';
import { REVIEWER_ROLES } from '@/components/evidence/EvidenceReviewPanel';

export function reviewDueState(nextDue: string | null, today = new Date()): 'none' | 'ok' | 'soon' | 'overdue' {
  if (!nextDue) return 'none';
  const due = new Date(`${nextDue.slice(0, 10)}T23:59:59`);
  const days = (due.getTime() - today.getTime()) / 86400_000;
  if (days < 0) return 'overdue';
  if (days <= 14) return 'soon';
  return 'ok';
}

/** Periodic review: confirm the control still works, on its review cadence. */
export function ControlReviewCard({ control }: { control: ControlRow }) {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const role = orgCtx?.role ?? 'staff';
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<'effective' | 'needs_work'>('effective');
  const [note, setNote] = useState('');
  const assessmentId = control.assessmentId!;

  const reviews = useQuery({ queryKey: ['controlReviews', assessmentId], queryFn: () => fetchControlReviews(assessmentId), enabled: !!assessmentId });
  const record = useMutation({
    mutationFn: () => recordControlReview(assessmentId, outcome, note),
    onSuccess: () => {
      setOpen(false);
      setNote('');
      setOutcome('effective');
      queryClient.invalidateQueries({ queryKey: ['controlReviews', assessmentId] });
      queryClient.invalidateQueries({ queryKey: ['controls', orgId] });
      queryClient.invalidateQueries({ queryKey: ['tasks', orgId] });
      queryClient.invalidateQueries({ queryKey: ['frameworkStats', orgId] });
      queryClient.invalidateQueries({ queryKey: ['controlHistory', assessmentId] });
      queryClient.invalidateQueries({ queryKey: ['myWork'] });
    },
  });

  const canRecord = REVIEWER_ROLES.has(role) || control.ownerId === userId;
  const due = reviewDueState(control.nextReviewDue);
  const list = reviews.data ?? [];

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <CalendarCheck size={15} className="text-navy" />
            <span className="text-xs font-bold uppercase tracking-wider text-navy">Periodic review</span>
            {control.reviewFrequency && <Badge label={REVIEW_FREQUENCY_LABEL[control.reviewFrequency] ?? control.reviewFrequency} tone="neutral" />}
            {due === 'overdue' && <Badge label="Overdue" tone="critical" />}
            {due === 'soon' && <Badge label="Due soon" tone="warning" />}
          </div>
          <p className="text-sm text-ink-secondary">
            Last reviewed: <span className="font-medium text-navy">{control.lastReviewedAt ? fmtDate(control.lastReviewedAt) : 'never'}</span>
            {' · '}Next review: <span className={`font-medium ${due === 'overdue' ? 'text-crimson' : 'text-navy'}`}>
              {control.nextReviewDue ? fmtDate(control.nextReviewDue) : control.status === 'implemented' ? 'not scheduled' : 'set when implemented'}
            </span>
          </p>
        </div>
        {canRecord && (
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Record review</Button>
        )}
      </div>

      {list.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-line pt-3">
          {list.slice(0, 5).map((r) => (
            <li key={r.id} className="flex items-start gap-2 text-xs">
              {r.outcome === 'effective'
                ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald" />
                : <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber" />}
              <div className="min-w-0">
                <p className="text-ink">
                  <span className="font-semibold">{r.outcome === 'effective' ? 'Working as described' : 'Needs work'}</span>
                  {' — '}{r.note}
                </p>
                <p className="font-mono text-[11px] text-ink-muted">
                  {fmtDate(r.reviewed_at)}{r.reviewer?.full_name ? ` · ${r.reviewer.full_name}` : ''} · {r.evidence_count} approved evidence
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={`Review ${control.controlCode}`}>
        <div className="space-y-3">
          <p className="text-xs text-ink-secondary">
            Confirm the control still works as described and its evidence is current. The review is recorded permanently
            and sets the next due date.
          </p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Outcome">
            {([
              ['effective', 'Working as described'],
              ['needs_work', 'Needs work'],
            ] as const).map(([v, l]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={outcome === v}
                onClick={() => setOutcome(v)}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  outcome === v ? (v === 'effective' ? 'border-emerald bg-emerald-light text-emerald' : 'border-amber bg-amber-light text-amber-dark') : 'border-line text-ink-secondary hover:border-navy'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
          {outcome === 'needs_work' && control.status === 'implemented' && (
            <p className="text-[11px] text-amber-dark">The control will move to Needs review until it is fixed.</p>
          )}
          <Textarea label="What did you check? *" rows={3} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Compared the user list with HR leavers for Oct–Dec; all access removed within 24 hours." />
          {record.isError && <p className="text-xs text-crimson">{(record.error as Error).message}</p>}
          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" loading={record.isPending} disabled={note.trim().length < 10} onClick={() => record.mutate()}>Record review</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
