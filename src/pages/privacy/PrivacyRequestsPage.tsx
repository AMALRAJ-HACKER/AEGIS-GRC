import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserCheck, Plus, ChevronRight } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { useCurrentOrg } from '@/hooks/useOrg';
import { REQUEST_CHANNELS, REQUEST_TYPES, channelLabel, fmtIST, requestState, requestTypeLabel } from '@/lib/regulatory';
import { createPrivacyRequest, fetchPrivacyRequests, type PrivacyRequest } from '@/services/registers';
import { ObligationBadge, fromLocalInput, toLocalInput, useNow } from '@/components/registers/shared';

type Tab = 'open' | 'overdue' | 'closed' | 'all';
export const REQUEST_STATUS_LABEL: Record<string, string> = {
  received: 'Received', verifying: 'Verifying identity', in_progress: 'In progress', completed: 'Completed', rejected: 'Refused',
};
const isOpen = (r: PrivacyRequest) => r.status !== 'completed' && r.status !== 'rejected';

export function PrivacyRequestsPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const navigate = useNavigate();
  const now = useNow(60_000);
  const [tab, setTab] = useState<Tab>('open');
  const [creating, setCreating] = useState(false);

  const q = useQuery({ queryKey: ['privacyRequests', orgId], queryFn: () => fetchPrivacyRequests(orgId), enabled: !!orgId });
  const list = q.data ?? [];

  const stats = useMemo(() => {
    const open = list.filter(isOpen);
    const closed = list.filter((r) => !isOpen(r));
    const onTime = closed.filter((r) => { const s = requestState(r, now); return s.kind === 'done' && s.onTime; }).length;
    return {
      open: open.length,
      overdue: open.filter((r) => requestState(r, now).kind === 'overdue').length,
      dueSoon: open.filter((r) => { const s = requestState(r, now); return s.kind === 'due' && s.msLeft < 7 * 86400_000; }).length,
      onTimeRate: closed.length ? Math.round((onTime / closed.length) * 100) : null,
    };
  }, [list, now]);

  const visible = list.filter((r) => {
    if (tab === 'all') return true;
    if (tab === 'closed') return !isOpen(r);
    if (tab === 'overdue') return isOpen(r) && requestState(r, now).kind === 'overdue';
    return isOpen(r);
  });
  if (tab === 'open' || tab === 'overdue') visible.sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">Data Principal Requests</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
            Access, correction, erasure, nomination, consent withdrawal and grievances under the DPDP Act. Each request gets a
            due date (90 days by default — the outer limit for grievances under the DPDP Rules) and a permanent record.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}><Plus size={15} /> Log request</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Open requests" value={String(stats.open)} />
        <Stat label="Due within 7 days" value={String(stats.dueSoon)} tone={stats.dueSoon ? 'warning' : undefined} />
        <Stat label="Overdue" value={String(stats.overdue)} tone={stats.overdue ? 'critical' : undefined} />
        <Stat label="Closed on time" value={stats.onTimeRate == null ? '—' : `${stats.onTimeRate}%`} />
      </div>

      <TabIndicator<Tab>
        tabs={[
          { id: 'open', label: 'Open', badge: stats.open },
          { id: 'overdue', label: 'Overdue', badge: stats.overdue },
          { id: 'closed', label: 'Closed', badge: list.length - stats.open },
          { id: 'all', label: 'All', badge: list.length },
        ]}
        active={tab}
        onChange={setTab}
        ariaLabel="Filter requests"
      />

      {q.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : q.isError ? (
        <Card><CardBody className="py-10 text-center text-sm text-crimson">{(q.error as Error).message}</CardBody></Card>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<UserCheck size={22} />}
          title={tab === 'overdue' ? 'Nothing overdue' : 'No requests here'}
          message="Log every request from a Data Principal — by email, form, phone or a Consent Manager — so each one has a deadline and a record."
          action={<Button size="sm" onClick={() => setCreating(true)}>Log request</Button>}
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {visible.map((r) => (
              <li key={r.id}>
                <Link to={`/privacy-requests/${r.id}`} className="flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-surface-subtle/40 md:flex-row md:items-center md:gap-4">
                  <span className="w-32 shrink-0 font-mono text-xs font-semibold text-navy">{r.reference}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-navy">{requestTypeLabel(r.request_type)} — {r.principal_name}</span>
                    <span className="block truncate text-[11px] text-ink-muted">{channelLabel(r.channel)} · received {fmtIST(r.received_at)} · due {fmtIST(r.due_at)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <Badge label={REQUEST_STATUS_LABEL[r.status] ?? r.status} tone={r.status === 'completed' ? 'success' : r.status === 'rejected' ? 'neutral' : 'default'} />
                    <ObligationBadge state={requestState(r, now)} />
                  </span>
                  <ChevronRight size={15} className="hidden text-ink-muted md:block" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <CreateRequestModal open={creating} onClose={() => setCreating(false)} orgId={orgId}
        onCreated={(r) => { setCreating(false); navigate(`/privacy-requests/${r.id}`); }} />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'warning' | 'critical' }) {
  const color = tone === 'critical' ? 'text-crimson' : tone === 'warning' ? 'text-amber' : 'text-navy';
  return (
    <Card className="p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
    </Card>
  );
}

function CreateRequestModal({ open, onClose, orgId, onCreated }: { open: boolean; onClose: () => void; orgId: string; onCreated: (r: PrivacyRequest) => void }) {
  const queryClient = useQueryClient();
  const blank = () => {
    const now = new Date();
    return {
      type: 'access', name: '', contact: '', channel: 'email', details: '',
      received: toLocalInput(now.toISOString()), due: toLocalInput(new Date(now.getTime() + 90 * 86400_000).toISOString()),
    };
  };
  const [f, setF] = useState(blank);

  const create = useMutation({
    mutationFn: () => {
      const receivedAt = fromLocalInput(f.received);
      const dueAt = fromLocalInput(f.due);
      if (!f.name.trim()) throw new Error('Enter the name of the Data Principal.');
      if (f.contact.trim().length < 3) throw new Error('Enter how to reach them (email or phone).');
      if (!receivedAt || !dueAt) throw new Error('Enter the received and due dates.');
      return createPrivacyRequest(orgId, {
        request_type: f.type as PrivacyRequest['request_type'], principal_name: f.name.trim(), principal_contact: f.contact.trim(),
        channel: f.channel, details: f.details.trim() || null, received_at: receivedAt, due_at: dueAt,
      });
    },
    onSuccess: (r) => { queryClient.invalidateQueries({ queryKey: ['privacyRequests', orgId] }); setF(blank()); onCreated(r); },
  });

  const onReceived = (v: string) => {
    const d = fromLocalInput(v);
    setF({ ...f, received: v, due: d ? toLocalInput(new Date(new Date(d).getTime() + 90 * 86400_000).toISOString()) : f.due });
  };

  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };
  const type = REQUEST_TYPES.find((t) => t.value === f.type);

  return (
    <Modal open={open} onClose={onClose} title="Log a Data Principal request" wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Request" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {REQUEST_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label} ({t.section})</option>)}
          </Select>
          <Select label="Received by" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
            {REQUEST_CHANNELS.map((c) => <option key={c} value={c}>{channelLabel(c)}</option>)}
          </Select>
          <Input label="Data Principal name *" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="off" />
          <Input label="Contact (email / phone) *" value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} autoComplete="off" />
          <Input label="Received at" type="datetime-local" value={f.received} onChange={(e) => onReceived(e.target.value)} />
          <Input label="Respond by" type="datetime-local" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />
        </div>
        <Textarea label="What they asked for" rows={3} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} />
        <p className="text-[11px] text-ink-muted">
          Counts towards {type?.control ?? 'the DPDP rights controls'}. Record only what you need to handle the request — this register holds personal data too.
        </p>
        {create.isError && <p className="text-xs text-crimson">{(create.error as Error).message}</p>}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button size="sm" type="submit" loading={create.isPending}>Log request</Button>
        </div>
      </form>
    </Modal>
  );
}
