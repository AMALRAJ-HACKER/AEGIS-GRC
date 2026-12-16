import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileText, Check } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/States';
import { useCurrentOrg } from '@/hooks/useOrg';
import { REQUEST_TYPES, channelLabel, fmtIST, requestResponseLetter, requestState, requestTypeLabel, type ReportOrg } from '@/lib/regulatory';
import { fetchPrivacyRequest, updatePrivacyRequest, type PrivacyRequest, type PrivacyRequestInput } from '@/services/registers';
import { fetchMembers } from '@/services/api';
import { DocumentModal, ObligationBadge, RegisterHistory, fromLocalInput, toLocalInput, useNow } from '@/components/registers/shared';
import { REQUEST_STATUS_LABEL } from './PrivacyRequestsPage';

export function PrivacyRequestDetailPage() {
  const { requestId = '' } = useParams();
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const queryClient = useQueryClient();
  const now = useNow(60_000);
  const [letter, setLetter] = useState(false);

  const q = useQuery({ queryKey: ['privacyRequest', requestId], queryFn: () => fetchPrivacyRequest(orgId, requestId), enabled: !!orgId && !!requestId });
  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => fetchMembers(orgId), enabled: !!orgId });

  const save = useMutation({
    mutationFn: (fields: PrivacyRequestInput) => updatePrivacyRequest(requestId, fields),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['privacyRequest', requestId] });
      queryClient.invalidateQueries({ queryKey: ['privacyRequests', orgId] });
      queryClient.invalidateQueries({ queryKey: ['registerEvents', requestId] });
    },
  });

  const r = q.data;
  const [outcome, setOutcome] = useState('');
  const [due, setDue] = useState('');
  useEffect(() => { if (r) { setOutcome(r.outcome ?? ''); setDue(toLocalInput(r.due_at)); } }, [r?.updated_at]);

  if (q.isLoading) return <Skeleton className="h-96 w-full" />;
  if (q.isError) return <Card><CardBody className="py-10 text-center text-sm text-crimson">{(q.error as Error).message}</CardBody></Card>;
  if (!r) return <Card><CardBody className="py-10 text-center text-sm text-ink-secondary">Request not found.</CardBody></Card>;

  const closed = r.status === 'completed' || r.status === 'rejected';
  const type = REQUEST_TYPES.find((t) => t.value === r.request_type);
  const org: ReportOrg = {
    name: (orgCtx?.org as any)?.name ?? 'Your organisation',
    contactName: (orgCtx?.profile as any)?.full_name ?? null,
    contactEmail: (orgCtx?.profile as any)?.email ?? null,
  };
  const needsProcessors = r.request_type === 'erasure' || r.request_type === 'correction' || r.request_type === 'consent_withdrawal';

  const close = (status: 'completed' | 'rejected') => save.mutate({ status, outcome: outcome.trim() || null });

  return (
    <div className="space-y-5">
      <Link to="/privacy-requests" className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-navy">
        <ArrowLeft size={14} /> Data Principal Requests
      </Link>

      <div className="flex flex-col gap-3 border-b border-line pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-mono text-xs font-semibold text-ink-muted">{r.reference}</p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-navy">{requestTypeLabel(r.request_type)} — {r.principal_name}</h1>
          <p className="mt-1 text-xs text-ink-secondary">
            DPDP Act {type?.section} · {channelLabel(r.channel)} · received {fmtIST(r.received_at)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge label={REQUEST_STATUS_LABEL[r.status] ?? r.status} tone={r.status === 'completed' ? 'success' : 'default'} />
          <ObligationBadge state={requestState(r, now)} />
        </div>
      </div>

      {save.isError && <div className="rounded-lg border border-crimson/30 bg-crimson-light px-4 py-3 text-sm text-crimson">{(save.error as Error).message}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardBody className="space-y-3">
              <h2 className="text-sm font-semibold text-navy">Request</h2>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-[11px] font-semibold uppercase text-ink-muted">Contact</dt><dd className="text-navy">{r.principal_contact}</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase text-ink-muted">Respond by</dt><dd className="text-navy">{fmtIST(r.due_at)}</dd></div>
              </dl>
              {r.details && <p className="whitespace-pre-wrap rounded-lg bg-surface-subtle/50 p-3 text-sm text-ink">{r.details}</p>}
              {!closed && (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[200px]"><Input label="Change due date" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></div>
                  {due !== toLocalInput(r.due_at) && (
                    <Button size="sm" loading={save.isPending} onClick={() => save.mutate({ due_at: fromLocalInput(due) ?? r.due_at })}>Save</Button>
                  )}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-4">
              <h2 className="text-sm font-semibold text-navy">Handling</h2>
              <Checklist
                done={!!r.identity_verified_at}
                label="Identity of the Data Principal verified"
                hint="Confirm the request comes from the person (or their nominee) before disclosing or changing data."
                disabled={closed || save.isPending}
                onToggle={(v) => save.mutate({ identity_verified_at: v ? new Date().toISOString() : null, ...(v && r.status === 'received' ? { status: 'in_progress' } : {}) })}
              />
              {needsProcessors && (
                <Checklist
                  done={!!r.processors_notified_at}
                  label="Data Processors told to act on it"
                  hint="Corrections, erasure and consent withdrawal must also be carried out by processors holding the data (s.6(6), s.8(7))."
                  disabled={closed || save.isPending}
                  onToggle={(v) => save.mutate({ processors_notified_at: v ? new Date().toISOString() : null })}
                />
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label="Status" value={r.status} disabled={save.isPending}
                  onChange={(e) => {
                    const s = e.target.value as PrivacyRequest['status'];
                    if (s === 'completed' || s === 'rejected') close(s); else save.mutate({ status: s });
                  }}>
                  {Object.entries(REQUEST_STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
                <Select label="Owner" value={r.owner_id ?? ''} disabled={closed || save.isPending} onChange={(e) => save.mutate({ owner_id: e.target.value || null })}>
                  <option value="">Unassigned</option>
                  {(members.data ?? []).map((m: any) => <option key={m.user_id} value={m.user_id}>{m.profile?.full_name || m.profile?.email}</option>)}
                </Select>
              </div>
              <Textarea label="Outcome (required to close)" rows={4} value={outcome} disabled={closed} onChange={(e) => setOutcome(e.target.value)}
                placeholder="What was done — or, if refused, the reason (e.g. data must be kept under a law)." />
              {!closed ? (
                <div className="flex flex-wrap justify-end gap-2">
                  {outcome !== (r.outcome ?? '') && <Button size="sm" variant="secondary" loading={save.isPending} onClick={() => save.mutate({ outcome: outcome.trim() || null })}>Save outcome</Button>}
                  <Button size="sm" variant="secondary" disabled={save.isPending} onClick={() => close('rejected')}>Refuse request</Button>
                  <Button size="sm" disabled={save.isPending} onClick={() => close('completed')}><Check size={14} /> Mark completed</Button>
                </div>
              ) : (
                <p className="text-xs text-ink-secondary">Closed {fmtIST(r.completed_at)}. Change the status to reopen it.</p>
              )}
              <div className="border-t border-line pt-3">
                <Button size="sm" variant="ghost" onClick={() => setLetter(true)}><FileText size={14} /> Draft reply to the Data Principal</Button>
              </div>
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardBody>
            <h2 className="mb-3 text-sm font-semibold text-navy">History</h2>
            <RegisterHistory orgId={orgId} userId={userId} register="privacy_request" recordId={r.id} />
          </CardBody>
        </Card>
      </div>

      {letter && (
        <DocumentModal
          open
          onClose={() => setLetter(false)}
          title="Reply to the Data Principal"
          text={requestResponseLetter({ ...r, outcome }, org)}
          fileName={`${r.reference}-response.txt`}
          orgId={orgId}
          userId={userId}
          controlCode={type?.control ?? 'DPDP-S13'}
          evidenceTitle={`${r.reference} — response to ${requestTypeLabel(r.request_type).toLowerCase()} request`}
        />
      )}
    </div>
  );
}

function Checklist({ done, label, hint, disabled, onToggle }: { done: boolean; label: string; hint: string; disabled: boolean; onToggle: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3">
      <input type="checkbox" className="mt-0.5" checked={done} disabled={disabled} onChange={(e) => onToggle(e.target.checked)} />
      <span>
        <span className="block text-sm font-medium text-navy">{label}</span>
        <span className="block text-[11px] text-ink-muted">{hint}</span>
      </span>
    </label>
  );
}
