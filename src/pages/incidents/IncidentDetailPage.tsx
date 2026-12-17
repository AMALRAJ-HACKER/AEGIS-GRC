import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileText, Clock } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/States';
import { useCurrentOrg } from '@/hooks/useOrg';
import {
  CERT_IN_HOURS, DPB_REPORT_HOURS, INCIDENT_CATEGORIES, boardDetailedReport, boardIntimation, categoryLabel, certInReport,
  fmtIST, incidentObligations, principalNotice, type ObligationState, type ReportOrg,
} from '@/lib/regulatory';
import { fetchIncident, updateIncident, type Incident, type IncidentInput } from '@/services/registers';
import { fetchMembers } from '@/services/api';
import { DocumentModal, ObligationBadge, RegisterHistory, fromLocalInput, toLocalInput, useNow } from '@/components/registers/shared';

type DocKind = 'certin' | 'intimation' | 'report' | 'notice';

export function IncidentDetailPage() {
  const { incidentId = '' } = useParams();
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const queryClient = useQueryClient();
  const now = useNow();
  const [doc, setDoc] = useState<DocKind | null>(null);

  const q = useQuery({ queryKey: ['incident', incidentId], queryFn: () => fetchIncident(orgId, incidentId), enabled: !!orgId && !!incidentId });
  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => fetchMembers(orgId), enabled: !!orgId });

  const save = useMutation({
    mutationFn: (fields: IncidentInput) => updateIncident(incidentId, fields),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incident', incidentId] });
      queryClient.invalidateQueries({ queryKey: ['incidents', orgId] });
      queryClient.invalidateQueries({ queryKey: ['registerEvents', incidentId] });
    },
  });

  if (q.isLoading) return <Skeleton className="h-96 w-full" />;
  if (q.isError) return <Card><CardBody className="py-10 text-center text-sm text-crimson">{(q.error as Error).message}</CardBody></Card>;
  const i = q.data;
  if (!i) return <Card><CardBody className="py-10 text-center text-sm text-ink-secondary">Incident not found.</CardBody></Card>;

  const o = incidentObligations(i, now);
  const closed = i.status === 'closed';
  const org: ReportOrg = {
    name: (orgCtx?.org as any)?.name ?? 'Your organisation',
    contactName: (orgCtx?.profile as any)?.full_name ?? null,
    contactEmail: (orgCtx?.profile as any)?.email ?? null,
    contactPhone: (orgCtx?.profile as any)?.phone ?? null,
  };

  const docs: Record<DocKind, { title: string; text: string; control: string; file: string; ev: string }> = {
    certin: { title: 'CERT-In incident report', text: certInReport(i, org), control: 'CI-1', file: `${i.reference}-cert-in-report.txt`, ev: `${i.reference} — CERT-In incident report` },
    intimation: { title: 'Intimation to the Data Protection Board', text: boardIntimation(i, org), control: 'DPDP-S8(6)', file: `${i.reference}-dpb-intimation.txt`, ev: `${i.reference} — Board intimation` },
    report: { title: 'Detailed report to the Data Protection Board', text: boardDetailedReport(i, org), control: 'DPDP-S8(6)', file: `${i.reference}-dpb-72h-report.txt`, ev: `${i.reference} — Board 72-hour report` },
    notice: { title: 'Notice to affected Data Principals', text: principalNotice(i, org), control: 'DPDP-S8(6)', file: `${i.reference}-principal-notice.txt`, ev: `${i.reference} — Data Principal notice` },
  };

  return (
    <div className="space-y-5">
      <Link to="/incidents" className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-navy">
        <ArrowLeft size={14} /> Incident Register
      </Link>

      <div className="flex flex-col gap-3 border-b border-line pb-5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-ink-muted">{i.reference}</p>
          <h1 className="mt-1 font-display text-2xl font-medium tracking-tight text-navy">{i.title}</h1>
          <p className="mt-1 text-xs text-ink-secondary">
            {categoryLabel(i.category)} · detected {fmtIST(i.detected_at)}
            {i.occurred_at ? ` · occurred ${fmtIST(i.occurred_at)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Select label="Status" value={i.status} onChange={(e) => save.mutate({ status: e.target.value as Incident['status'] })} disabled={save.isPending}>
            <option value="open">Open</option>
            <option value="contained">Contained</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </Select>
        </div>
      </div>

      {save.isError && (
        <div className="rounded-lg border border-crimson/30 bg-crimson-light px-4 py-3 text-sm text-crimson">{(save.error as Error).message}</div>
      )}

      {/* Regulatory clocks */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardBody className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-navy">CERT-In report</h2>
                <p className="text-xs text-ink-secondary">Within {CERT_IN_HOURS} hours of detection · CERT-In Directions 2022 (ii)</p>
              </div>
              <ObligationBadge state={o.certIn} />
            </div>
            {i.cert_in_reportable ? (
              <>
                <DueLine state={o.certIn} />
                <RecordTime
                  label="Reported to CERT-In at"
                  value={i.cert_in_reported_at}
                  disabled={closed || save.isPending}
                  onSave={(v) => save.mutate({ cert_in_reported_at: v })}
                />
                <ReferenceField value={i.cert_in_reference} disabled={closed || save.isPending} onSave={(v) => save.mutate({ cert_in_reference: v })} />
                <Button size="sm" variant="secondary" onClick={() => setDoc('certin')}><FileText size={14} /> Draft CERT-In report</Button>
              </>
            ) : (
              <p className="text-xs text-ink-secondary">Not reportable: {i.not_reportable_reason}</p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-navy">DPDP personal data breach</h2>
                <p className="text-xs text-ink-secondary">DPDP Act s.8(6) · DPDP Rules 2025, Rule 7</p>
              </div>
              <label className="flex items-center gap-2 text-xs text-navy">
                <input type="checkbox" checked={i.personal_data_involved} disabled={closed || save.isPending}
                  onChange={(e) => save.mutate({ personal_data_involved: e.target.checked })} />
                Personal data involved
              </label>
            </div>
            {i.personal_data_involved ? (
              <div className="space-y-4">
                <Step title="1. Intimate the Data Protection Board" hint="Without delay" state={o.dpbIntimation}
                  value={i.dpb_intimated_at} disabled={closed || save.isPending}
                  onSave={(v) => save.mutate({ dpb_intimated_at: v })} onDraft={() => setDoc('intimation')} />
                <Step title="2. Notify each affected Data Principal" hint="Without delay" state={o.principals}
                  value={i.principals_notified_at} disabled={closed || save.isPending}
                  onSave={(v) => save.mutate({ principals_notified_at: v })} onDraft={() => setDoc('notice')} />
                <Step title="3. Detailed report to the Board" hint={`Within ${DPB_REPORT_HOURS} hours of detection`} state={o.dpbReport}
                  value={i.dpb_report_submitted_at} disabled={closed || save.isPending}
                  onSave={(v) => save.mutate({ dpb_report_submitted_at: v })} onDraft={() => setDoc('report')} />
              </div>
            ) : (
              <p className="text-xs text-ink-secondary">
                No personal data recorded as affected. Tick the box if that changes — the Board and Data Principal steps then apply.
              </p>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <DetailsForm incident={i} members={members.data ?? []} saving={save.isPending} onSave={(f) => save.mutate(f)} />
        </div>
        <Card>
          <CardBody>
            <h2 className="mb-3 text-sm font-semibold text-navy">History</h2>
            <RegisterHistory orgId={orgId} userId={userId} register="incident" recordId={i.id} />
          </CardBody>
        </Card>
      </div>

      {doc && (
        <DocumentModal
          open
          onClose={() => setDoc(null)}
          title={docs[doc].title}
          text={docs[doc].text}
          fileName={docs[doc].file}
          orgId={orgId}
          userId={userId}
          controlCode={docs[doc].control}
          evidenceTitle={docs[doc].ev}
        />
      )}
    </div>
  );
}

function DueLine({ state }: { state: ObligationState }) {
  if (state.kind !== 'due' && state.kind !== 'overdue' && state.kind !== 'done') return null;
  if (!state.dueAt) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
      <Clock size={13} /> Deadline {fmtIST(state.dueAt)}
    </p>
  );
}

function RecordTime({ label, value, disabled, onSave }: { label: string; value: string | null; disabled: boolean; onSave: (v: string | null) => void }) {
  const [v, setV] = useState(toLocalInput(value));
  useEffect(() => setV(toLocalInput(value)), [value]);
  const dirty = v !== toLocalInput(value);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-[200px] flex-1">
        <Input label={label} type="datetime-local" value={v} disabled={disabled} onChange={(e) => setV(e.target.value)} />
      </div>
      {!value && (
        <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onSave(new Date().toISOString())}>Done now</Button>
      )}
      {dirty && <Button size="sm" disabled={disabled} onClick={() => onSave(fromLocalInput(v))}>Save</Button>}
    </div>
  );
}

function ReferenceField({ value, disabled, onSave }: { value: string | null; disabled: boolean; onSave: (v: string | null) => void }) {
  const [v, setV] = useState(value ?? '');
  useEffect(() => setV(value ?? ''), [value]);
  return (
    <div className="flex items-end gap-2">
      <div className="flex-1"><Input label="CERT-In acknowledgement / reference" value={v} disabled={disabled} onChange={(e) => setV(e.target.value)} /></div>
      {v !== (value ?? '') && <Button size="sm" disabled={disabled} onClick={() => onSave(v.trim() || null)}>Save</Button>}
    </div>
  );
}

function Step({ title, hint, state, value, disabled, onSave, onDraft }: {
  title: string; hint: string; state: ObligationState; value: string | null; disabled: boolean;
  onSave: (v: string | null) => void; onDraft: () => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-line p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-navy">{title}</p>
          <p className="text-[11px] text-ink-muted">{hint}</p>
        </div>
        <ObligationBadge state={state} />
      </div>
      <DueLine state={state} />
      <RecordTime label="Done at" value={value} disabled={disabled} onSave={onSave} />
      <Button size="sm" variant="ghost" onClick={onDraft}><FileText size={14} /> Draft</Button>
    </div>
  );
}

function DetailsForm({ incident: i, members, saving, onSave }: {
  incident: Incident; members: any[]; saving: boolean; onSave: (f: IncidentInput) => void;
}) {
  const initial = () => ({
    title: i.title, category: i.category, severity: i.severity, systems: i.systems_affected ?? '', description: i.description ?? '',
    principals: i.principals_affected?.toString() ?? '', dataCategories: i.data_categories ?? '',
    containment: i.containment_actions ?? '', rootCause: i.root_cause ?? '', lessons: i.lessons_learned ?? '', owner: i.owner_id ?? '',
  });
  const [f, setF] = useState(initial);
  useEffect(() => setF(initial()), [i.updated_at]);
  const disabled = i.status === 'closed' || saving;

  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-navy">Investigation and response</h2>
          <Badge label={i.severity} tone={i.severity === 'critical' ? 'critical' : i.severity === 'high' ? 'warning' : 'neutral'} />
        </div>
        <Input label="Title" value={f.title} disabled={disabled} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Select label="Type" value={f.category} disabled={disabled} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {INCIDENT_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
          <Select label="Severity" value={f.severity} disabled={disabled} onChange={(e) => setF({ ...f, severity: e.target.value as Incident['severity'] })}>
            {['critical', 'high', 'medium', 'low'].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </Select>
          <Select label="Owner" value={f.owner} disabled={disabled} onChange={(e) => setF({ ...f, owner: e.target.value })}>
            <option value="">Unassigned</option>
            {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.profile?.full_name || m.profile?.email}</option>)}
          </Select>
        </div>
        <Input label="Systems / locations affected" value={f.systems} disabled={disabled} onChange={(e) => setF({ ...f, systems: e.target.value })} />
        <Textarea label="Description" rows={3} value={f.description} disabled={disabled} onChange={(e) => setF({ ...f, description: e.target.value })} />
        {i.personal_data_involved && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Data Principals affected" type="number" min={0} value={f.principals} disabled={disabled} onChange={(e) => setF({ ...f, principals: e.target.value })} />
            <Input label="Categories of personal data" value={f.dataCategories} disabled={disabled} onChange={(e) => setF({ ...f, dataCategories: e.target.value })} />
          </div>
        )}
        <Textarea label="Containment and mitigation actions" rows={3} value={f.containment} disabled={disabled} onChange={(e) => setF({ ...f, containment: e.target.value })} />
        <Textarea label="Root cause (required to close)" rows={3} value={f.rootCause} disabled={disabled} onChange={(e) => setF({ ...f, rootCause: e.target.value })} />
        <Textarea label="Lessons learned / measures to prevent recurrence" rows={3} value={f.lessons} disabled={disabled} onChange={(e) => setF({ ...f, lessons: e.target.value })} />
        <div className="flex justify-end border-t border-line pt-3">
          <Button size="sm" loading={saving} disabled={disabled} onClick={() => onSave({
            title: f.title.trim(), category: f.category, severity: f.severity, systems_affected: f.systems.trim() || null,
            description: f.description.trim() || null,
            principals_affected: f.principals.trim() ? Math.max(0, parseInt(f.principals, 10) || 0) : null,
            data_categories: f.dataCategories.trim() || null, containment_actions: f.containment.trim() || null,
            root_cause: f.rootCause.trim() || null, lessons_learned: f.lessons.trim() || null, owner_id: f.owner || null,
          })}>Save details</Button>
        </div>
        {i.status === 'closed' && <p className="text-[11px] text-ink-muted">Closed {fmtIST(i.closed_at)}. Reopen it to edit.</p>}
      </CardBody>
    </Card>
  );
}
