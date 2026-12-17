import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Siren, Plus, ChevronRight } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { useCurrentOrg } from '@/hooks/useOrg';
import {
  INCIDENT_CATEGORIES, categoryLabel, fmtIST, incidentObligations, isAnnexureCategory, nextIncidentDeadline,
} from '@/lib/regulatory';
import { createIncident, fetchIncidents, type Incident } from '@/services/registers';
import { ObligationBadge, fromLocalInput, toLocalInput, useNow } from '@/components/registers/shared';

type Tab = 'open' | 'closed' | 'all';
const SEVERITY_TONE = { critical: 'critical', high: 'warning', medium: 'info', low: 'neutral' } as const;
const STATUS_LABEL: Record<string, string> = { open: 'Open', contained: 'Contained', resolved: 'Resolved', closed: 'Closed' };

export function IncidentsPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const navigate = useNavigate();
  const now = useNow();
  const [tab, setTab] = useState<Tab>('open');
  const [creating, setCreating] = useState(false);

  const incidents = useQuery({ queryKey: ['incidents', orgId], queryFn: () => fetchIncidents(orgId), enabled: !!orgId, refetchInterval: 60_000 });
  const list = incidents.data ?? [];

  const summary = useMemo(() => {
    const open = list.filter((i) => i.status !== 'closed');
    const o = open.map((i) => incidentObligations(i, now));
    return {
      open: open.length,
      certInOverdue: o.filter((x) => x.certIn.kind === 'overdue').length,
      certInDue: o.filter((x) => x.certIn.kind === 'due').length,
      boardDue: o.filter((x) => x.dpbReport.kind === 'due' || x.dpbReport.kind === 'overdue').length,
    };
  }, [list, now]);

  const visible = list.filter((i) => (tab === 'all' ? true : tab === 'open' ? i.status !== 'closed' : i.status === 'closed'));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">Incident Register</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
            Log security incidents and personal data breaches the moment they’re noticed. The CERT-In 6-hour clock and the
            DPDP 72-hour Board report clock start at detection.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}><Plus size={15} /> Report incident</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Open incidents" value={summary.open} />
        <Stat label="CERT-In reports due" value={summary.certInDue} tone={summary.certInDue ? 'warning' : undefined} />
        <Stat label="CERT-In reports overdue" value={summary.certInOverdue} tone={summary.certInOverdue ? 'critical' : undefined} />
        <Stat label="Board reports pending" value={summary.boardDue} tone={summary.boardDue ? 'warning' : undefined} />
      </div>

      <TabIndicator<Tab>
        tabs={[
          { id: 'open', label: 'Open', badge: list.filter((i) => i.status !== 'closed').length },
          { id: 'closed', label: 'Closed', badge: list.filter((i) => i.status === 'closed').length },
          { id: 'all', label: 'All', badge: list.length },
        ]}
        active={tab}
        onChange={setTab}
        ariaLabel="Filter incidents"
      />

      {incidents.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : incidents.isError ? (
        <Card><CardBody className="py-10 text-center text-sm text-crimson">{(incidents.error as Error).message}</CardBody></Card>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Siren size={22} />}
          title={tab === 'closed' ? 'No closed incidents' : 'No open incidents'}
          message="When something happens, report it here first — the clock starts at detection."
          action={<Button size="sm" onClick={() => setCreating(true)}>Report incident</Button>}
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {visible.map((i) => <IncidentRow key={i.id} incident={i} now={now} />)}
          </ul>
        </Card>
      )}

      <CreateIncidentModal
        open={creating}
        onClose={() => setCreating(false)}
        orgId={orgId}
        onCreated={(i) => { setCreating(false); navigate(`/incidents/${i.id}`); }}
      />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'warning' | 'critical' }) {
  const color = tone === 'critical' ? 'text-crimson' : tone === 'warning' ? 'text-amber' : 'text-navy';
  return (
    <Card className="p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
    </Card>
  );
}

function IncidentRow({ incident: i, now }: { incident: Incident; now: Date }) {
  const next = i.status === 'closed' ? null : nextIncidentDeadline(i, now);
  return (
    <li>
      <Link to={`/incidents/${i.id}`} className="flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-surface-subtle/40 md:flex-row md:items-center md:gap-4">
        <span className="w-32 shrink-0 font-mono text-xs font-semibold text-navy">{i.reference}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-navy">{i.title}</span>
          <span className="block truncate text-[11px] text-ink-muted">{categoryLabel(i.category)} · detected {fmtIST(i.detected_at)}</span>
        </span>
        <span className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Badge label={i.severity} tone={SEVERITY_TONE[i.severity]} />
          {i.personal_data_involved && <Badge label="Personal data" tone="warning" />}
          <Badge label={STATUS_LABEL[i.status] ?? i.status} tone={i.status === 'closed' ? 'success' : 'default'} />
          {next && (
            <span className="flex items-center gap-1 text-[11px] text-ink-secondary">
              {next.label}: <ObligationBadge state={next.state} />
            </span>
          )}
        </span>
        <ChevronRight size={15} className="hidden text-ink-muted md:block" />
      </Link>
    </li>
  );
}

function CreateIncidentModal({ open, onClose, orgId, onCreated }: { open: boolean; onClose: () => void; orgId: string; onCreated: (i: Incident) => void }) {
  const queryClient = useQueryClient();
  const blank = () => ({
    title: '', category: 'unauthorised_access', severity: 'high', detected: toLocalInput(new Date().toISOString()), occurred: '',
    systems: '', description: '', personal: false, principals: '', dataCategories: '', reportable: true, notReportableReason: '',
  });
  const [f, setF] = useState(blank);
  const annexure = isAnnexureCategory(f.category);

  const create = useMutation({
    mutationFn: () => {
      const detectedAt = fromLocalInput(f.detected);
      if (!detectedAt) throw new Error('Enter when the incident was detected.');
      if (f.title.trim().length < 3) throw new Error('Give the incident a short title.');
      const reportable = annexure ? true : f.reportable;
      return createIncident(orgId, {
        title: f.title.trim(), category: f.category, severity: f.severity as Incident['severity'],
        detected_at: detectedAt, occurred_at: fromLocalInput(f.occurred),
        systems_affected: f.systems.trim() || null, description: f.description.trim() || null,
        personal_data_involved: f.personal,
        principals_affected: f.personal && f.principals.trim() ? Math.max(0, parseInt(f.principals, 10) || 0) : null,
        data_categories: f.personal ? f.dataCategories.trim() || null : null,
        cert_in_reportable: reportable, not_reportable_reason: reportable ? null : f.notReportableReason.trim(),
      });
    },
    onSuccess: (i) => {
      queryClient.invalidateQueries({ queryKey: ['incidents', orgId] });
      setF(blank());
      onCreated(i);
    },
  });

  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };

  return (
    <Modal open={open} onClose={onClose} title="Report an incident" wide>
      <form onSubmit={submit} className="space-y-3">
        <Input label="What happened? *" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Customer database snapshot was public" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Incident type (CERT-In Annexure I)" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {INCIDENT_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
          <Select label="Severity" value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value })}>
            {['critical', 'high', 'medium', 'low'].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </Select>
          <Input label="Detected at * (clock starts here)" type="datetime-local" value={f.detected} onChange={(e) => setF({ ...f, detected: e.target.value })} />
          <Input label="Occurred at (if known)" type="datetime-local" value={f.occurred} onChange={(e) => setF({ ...f, occurred: e.target.value })} />
        </div>
        <Input label="Systems / locations affected" value={f.systems} onChange={(e) => setF({ ...f, systems: e.target.value })} placeholder="e.g. prod-db-1 (ap-south-1), customer portal" />
        <Textarea label="Description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} />

        {annexure ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            This is a CERT-In Annexure I incident type: it must be reported to CERT-In within 6 hours of detection.
          </p>
        ) : (
          <div className="space-y-2 rounded-lg border border-line p-3">
            <label className="flex items-center gap-2 text-sm text-navy">
              <input type="checkbox" checked={f.reportable} onChange={(e) => setF({ ...f, reportable: e.target.checked })} />
              Report to CERT-In anyway
            </label>
            {!f.reportable && (
              <Textarea label="Why it is not reportable *" value={f.notReportableReason} onChange={(e) => setF({ ...f, notReportableReason: e.target.value })} rows={2}
                placeholder="e.g. Phishing email blocked at the gateway; no system was compromised." />
            )}
          </div>
        )}

        <div className="space-y-2 rounded-lg border border-line p-3">
          <label className="flex items-center gap-2 text-sm text-navy">
            <input type="checkbox" checked={f.personal} onChange={(e) => setF({ ...f, personal: e.target.checked })} />
            Personal data may be affected (DPDP personal data breach)
          </label>
          {f.personal && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Data Principals affected (estimate)" type="number" min={0} value={f.principals} onChange={(e) => setF({ ...f, principals: e.target.value })} />
              <Input label="Categories of personal data" value={f.dataCategories} onChange={(e) => setF({ ...f, dataCategories: e.target.value })} placeholder="e.g. names, phone numbers, PAN" />
            </div>
          )}
        </div>

        {create.isError && <p className="text-xs text-crimson">{(create.error as Error).message}</p>}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button size="sm" type="submit" loading={create.isPending}>Report incident</Button>
        </div>
      </form>
    </Modal>
  );
}
