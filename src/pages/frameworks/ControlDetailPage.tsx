import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Sparkles,
  Upload,
  CheckSquare,
  BookOpen,
  ShieldAlert,
  FolderOpen,
  User,
  ChevronRight,
  Cpu,
  History,
  FileText,
} from 'lucide-react';
import { useCurrentOrg } from '@/hooks/useOrg';
import { ControlReviewCard } from '@/components/frameworks/ControlReviewCard';
import {
  fetchControls,
  fetchControlActivity,
  fetchMembers,
  setAssessmentStatus,
  setAssessmentOwner,
  setAssessmentNotes,
  fetchEvidence,
  fetchTasks,
  signedEvidenceUrl,
} from '@/services/api';
import { fetchCheckResultsForOrg, type StoredCheckResult } from '@/services/checkEngine';
import {
  detectFailedSinceYesterday,
  getChecksForControl,
  stripSensitiveFields,
  describeCheck,
  checkMetadata,
  hasFetchError,
  isAutomatedEvidence,
  crosswalkRationale,
} from '@/lib/checkEngine';
import { cleanTaskText } from '@/lib/taskMessages';
import { supabase } from '@/lib/supabase';
import {
  logActivity,
  controlLabel,
  evidenceHealth,
  healthTone,
  healthLabel,
  fmtDate,
  timeAgo,
  taskLabel,
  taskTone,
  isOverdue,
  priorityTone,
} from '@/lib/format';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton, EmptyState } from '@/components/ui/States';
import { Tabs } from '@/components/ui/Tabs';
import { READINESS_LABEL, READINESS_TONE, REVIEW_FREQUENCY_LABEL } from '@/lib/readiness';

const STATUSES = [
  'not_started',
  'in_progress',
  'implemented',
  'needs_review',
  'non_compliant',
  'not_applicable',
] as const;

type Tab = 'description' | 'guidance' | 'evidence' | 'tasks' | 'notes';

export function ControlDetailPage() {
  const { frameworkId, controlId } = useParams();
  const { orgId } = useCurrentOrg().data ?? { orgId: '' };
  const [tab, setTab] = useState<Tab>('description');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [notesDirty, setNotesDirty] = useState(false);
  const [notesSavedMsg, setNotesSavedMsg] = useState<string | null>(null);
  const [ownerModalOpen, setOwnerModalOpen] = useState(false);
  const [rawEvidenceModal, setRawEvidenceModal] = useState<StoredCheckResult | null>(null);
  const [naModalOpen, setNaModalOpen] = useState(false);
  const [naReason, setNaReason] = useState('');
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const controlsQ = useQuery({
    queryKey: ['controls', orgId, frameworkId],
    queryFn: () => fetchControls(orgId, frameworkId!),
    enabled: !!orgId && !!frameworkId,
  });

  const control = controlsQ.data?.controls.find((c) => c.controlId === controlId);
  const assessmentId = control?.assessmentId ?? null;

  useEffect(() => {
    if (control && !notesDirty) {
      setNotes(control.notes ?? '');
    }
  }, [control, notesDirty]);

  const evidenceQ = useQuery({
    queryKey: ['evidence', orgId],
    queryFn: () => fetchEvidence(orgId),
    enabled: !!orgId,
  });
  const tasksQ = useQuery({
    queryKey: ['tasks', orgId],
    queryFn: () => fetchTasks(orgId),
    enabled: !!orgId,
  });
  const membersQ = useQuery({
    queryKey: ['members', orgId],
    queryFn: () => fetchMembers(orgId),
    enabled: !!orgId,
  });
  const historyQ = useQuery({
    queryKey: ['controlHistory', assessmentId],
    queryFn: () => fetchControlActivity(assessmentId!),
    enabled: !!assessmentId,
  });
  const checkResultsQ = useQuery({
    queryKey: ['checkResults', orgId, control?.controlCode],
    queryFn: () => fetchCheckResultsForOrg(orgId, control!.controlCode),
    enabled: !!orgId && !!control?.controlCode,
  });
  const linkedRisksQ = useQuery({
    queryKey: ['controlRisks', assessmentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('risk_control_links')
        .select('risk_id, risk:risks(id, title, severity, status)')
        .eq('control_assessment_id', assessmentId!);
      if (error) throw error;
      return (data ?? []).map((x: any) => x.risk).filter(Boolean);
    },
    enabled: !!assessmentId,
  });

  const statusMut = useMutation({
    mutationFn: async ({ status, reason }: { status: string; reason?: string }) => {
      if (!assessmentId) throw new Error('This framework is not activated yet.');
      await setAssessmentStatus(assessmentId, status, undefined, reason ?? null);
      await logActivity(orgId, 'status_changed', 'control', assessmentId, {
        from: control?.status,
        to: status,
        control: control?.controlCode,
        ...(reason ? { na_reason: reason } : {}),
      });
    },
    onSuccess: () => {
      setNaModalOpen(false);
      setNaReason('');
      queryClient.invalidateQueries({ queryKey: ['controls', orgId, frameworkId] });
      queryClient.invalidateQueries({ queryKey: ['frameworkStats', orgId] });
      queryClient.invalidateQueries({ queryKey: ['controlHistory', assessmentId] });
    },
  });

  const ownerMut = useMutation({
    mutationFn: async (ownerId: string | null) => {
      if (!assessmentId) throw new Error('This framework is not activated yet.');
      await setAssessmentOwner(assessmentId, ownerId);
      await logActivity(orgId, 'control_owner_updated', 'control', assessmentId, {
        control: control?.controlCode,
        owner_id: ownerId,
      });
    },
    onSuccess: () => {
      setOwnerModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['controls', orgId, frameworkId] });
      queryClient.invalidateQueries({ queryKey: ['controlHistory', assessmentId] });
    },
  });

  const notesMut = useMutation({
    mutationFn: async () => {
      if (!assessmentId) throw new Error('This framework is not activated yet.');
      const trimmed = notes.trim() ? notes.trim() : null;
      await setAssessmentNotes(assessmentId, trimmed);
      await logActivity(orgId, 'control_notes_updated', 'control', assessmentId, {
        control: control?.controlCode,
      });
    },
    onSuccess: () => {
      setNotesDirty(false);
      setNotesSavedMsg('Implementation notes saved.');
      setTimeout(() => setNotesSavedMsg(null), 2500);
      queryClient.invalidateQueries({ queryKey: ['controls', orgId, frameworkId] });
      queryClient.invalidateQueries({ queryKey: ['controlHistory', assessmentId] });
    },
  });

  if (controlsQ.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading control details">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-9 w-80" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (!control) {
    return (
      <EmptyState
        icon={<ShieldAlert size={22} />}
        title="Control not found"
        message="This control is not in your register."
        action={
          <Button variant="secondary" size="sm" onClick={() => navigate(`/frameworks/${frameworkId}`)}>
            Back to controls
          </Button>
        }
      />
    );
  }

  const linkedEvidence = (evidenceQ.data ?? []).filter((e: any) =>
    e.links?.some((l: any) => l.control_assessment_id === assessmentId),
  );
  const linkedTasks = (tasksQ.data ?? []).filter((t: any) => t.linked_control_id === assessmentId);
  const linkedRisks = linkedRisksQ.data ?? [];

  const registeredChecks = getChecksForControl(control.controlCode);
  const scanHistory = checkResultsQ.data ?? [];
  const latestByCheck = new Map<string, StoredCheckResult>();
  scanHistory.forEach((res) => {
    if (!latestByCheck.has(res.check_id)) latestByCheck.set(res.check_id, res);
  });

  const regressedRowIds = new Set<string>();
  for (let i = 0; i < scanHistory.length; i += 1) {
    const cur = scanHistory[i];
    const prior = scanHistory.slice(i + 1);
    if (detectFailedSinceYesterday(prior, [cur]).length > 0) {
      regressedRowIds.add(cur.id);
    }
  }

  const rawSummary = rawEvidenceModal
    ? describeCheck(
        rawEvidenceModal,
        rawEvidenceModal.evidence?.source,
        hasFetchError(rawEvidenceModal.evidence?.raw_payload),
      )
    : null;

  const openCheckEvidence = (row: StoredCheckResult) => {
    if (row.evidence?.source === 'aws_live') {
      navigate(`/evidence/${row.evidence_id}`);
      return;
    }
    setRawEvidenceModal(row);
  };

  return (
    <div className="space-y-5">
      <div className="border-b border-line pb-4">
        <nav className="mb-1.5 text-xs text-ink-muted">
          <Link to="/frameworks" className="hover:text-accent">
            Frameworks
          </Link>{' '}
          /{' '}
          <Link to={`/frameworks/${frameworkId}`} className="hover:text-accent">
            {controlsQ.data?.framework?.name}
          </Link>{' '}
          / <span className="font-mono text-navy">{control.controlCode}</span>
        </nav>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-medium tracking-tight text-navy">{control.title}</h1>
            <p className="mt-0.5 text-xs text-ink-muted">{control.category}</p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                navigate('/ai', {
                  state: { context: `${controlsQ.data?.framework?.name} ${control.controlCode}: ${control.title}` },
                })
              }
            >
              <Sparkles size={14} stroke="currentColor" /> Ask AI
            </Button>
          </div>
        </div>
      </div>

      {/* Status + Control Owner */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Status</div>
            {!assessmentId && (
              <Link to="/frameworks" className="text-xs font-semibold text-accent hover:underline">
                Activate framework to enable assessments
              </Link>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  if (s === control.status) return;
                  if (s === 'not_applicable') { setNaReason(''); setNaModalOpen(true); return; }
                  statusMut.mutate({ status: s });
                }}
                disabled={statusMut.isPending || !assessmentId}
                title={assessmentId ? undefined : 'Activate the framework first'}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-ring disabled:cursor-not-allowed disabled:opacity-50 ${
                  control.status === s
                    ? 'border-navy bg-navy text-white'
                    : 'border-line bg-surface text-ink-secondary hover:border-navy hover:text-navy'
                }`}
              >
                {controlLabel(s)}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge label={READINESS_LABEL[control.readiness]} tone={READINESS_TONE[control.readiness]} />
            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
              {control.currentEvidenceCount} current evidence
              {control.updatedAt ? ` · last assessed ${fmtDate(control.updatedAt)}` : ''}
            </span>
          </div>
          {control.readiness === 'needs_evidence' && (
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Marked implemented, but nothing proves it yet. It counts towards your score once current evidence is
              linked and approved, or its automated checks pass.
            </p>
          )}
          {control.readiness === 'awaiting_review' && (
            <p className="mt-2 rounded-lg border border-accent/25 bg-accent-light px-3 py-2 text-xs text-accent-dark">
              Evidence is linked but no reviewer has approved it yet. It counts towards your score once someone other than
              the uploader approves it.
            </p>
          )}
          {control.status === 'not_applicable' && (
            <p className="mt-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-secondary">
              <span className="font-semibold text-navy">Why not applicable: </span>
              {control.naReason || 'No reason recorded — set the status again to add one.'}
              {control.statusSetBy === 'scope' && ' (from framework scope)'}
            </p>
          )}
          {statusMut.isError && (
            <p className="mt-2 text-xs text-crimson">{(statusMut.error as Error)?.message ?? 'Could not update the status.'}</p>
          )}
        </Card>

        <Card className="flex items-center justify-between gap-3 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-subtle text-navy">
              <User size={16} stroke="currentColor" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Control Owner</div>
              <div className="truncate text-sm font-semibold text-navy">
                {control.ownerName ?? 'Unassigned'}
              </div>
            </div>
          </div>
          {assessmentId && (
            <Button
              size="sm"
              variant="secondary"
              disabled={ownerMut.isPending}
              onClick={() => setOwnerModalOpen(true)}
            >
              Assign
            </Button>
          )}
        </Card>
      </div>

      {control.evidenceGuidance && (
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-navy">What an auditor expects to see</span>
                {control.reviewFrequency && (
                  <Badge label={REVIEW_FREQUENCY_LABEL[control.reviewFrequency] ?? control.reviewFrequency} tone="info" />
                )}
              </div>
              <p className="text-sm leading-relaxed text-ink-secondary">{control.evidenceGuidance}</p>
            </div>
            {assessmentId && control.status !== 'not_applicable' && (
              <Button size="sm" variant="secondary" onClick={() => navigate(`/evidence/upload?assessmentId=${assessmentId}`)}>
                <Upload size={14} stroke="currentColor" /> Add evidence
              </Button>
            )}
          </div>
        </Card>
      )}

      {assessmentId && control.status !== 'not_applicable' && <ControlReviewCard control={control} />}

      {/* Automated Checks */}
      {(registeredChecks.length > 0 || scanHistory.length > 0) && (
        <Card>
          <CardHeader
            title={`Automated Checks (${registeredChecks.length})`}
            subtitle={
              control.automationCoverage === 'partial'
                ? 'These checks cover part of this control. They are saved as supporting evidence and a failure moves it to Needs review and opens a task, but they never mark it Implemented — that takes your decision and a linked document covering the rest.'
                : 'All recent checks passing moves this control to Implemented; any failure moves it to Needs review and opens a task. Statuses set by a person to Needs review, Non-compliant or Not applicable are never overridden.'
            }
            action={
              <Link
                to="/checks"
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
              >
                <Cpu size={13} /> Run scan <ChevronRight size={13} />
              </Link>
            }
          />
          <CardBody className="space-y-3">
            {control?.automatedStatus && (
              <div className={`flex flex-wrap items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${control.automatedStatus === 'failing' ? 'border-red-200 bg-red-50 text-crimson' : control.automatedStatus === 'passing' ? 'border-emerald-200 bg-emerald-50 text-emerald' : 'border-line bg-canvas text-ink-secondary'}`}>
                <span className="font-semibold">
                  Automated status: {control.automatedStatus === 'passing' ? 'all checks passing' : control.automatedStatus === 'failing' ? 'a check is failing' : 'some checks could not be evaluated'}
                </span>
                {control.statusSetBy === 'automation' && <span>· Current status was set automatically</span>}
              </div>
            )}
            {registeredChecks.map((chk) => {
              const latest = latestByCheck.get(chk.id);
              const summary =
                latest &&
                describeCheck(latest, latest.evidence?.source, hasFetchError(latest.evidence?.raw_payload));
              return (
                <div key={chk.id} className="rounded-lg border border-line bg-canvas/50 p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-navy">{summary?.title ?? chk.title}</div>
                      <div className="font-mono text-xs text-ink-muted tabular-nums">
                        {chk.id} · rule v{latest?.rule_version ?? chk.version}
                      </div>
                    </div>
                    <Badge
                      label={summary?.label ?? 'Unknown'}
                      tone={summary?.tone ?? 'warning'}
                    />
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {summary?.reason ?? 'Run a scan in Automated Checks to evaluate this control.'}
                  </p>
                  {crosswalkRationale(chk.id, control.controlCode) && (
                    <p className="text-xs text-ink-muted">
                      <span className="font-semibold text-navy">Why it counts here: </span>
                      {crosswalkRationale(chk.id, control.controlCode)}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-ink-muted">
                    <span>{summary?.metadata ?? checkMetadata(chk.source)}</span>
                    {latest && (
                      <button
                        type="button"
                        onClick={() => openCheckEvidence(latest)}
                        className="font-semibold text-accent hover:underline focus-ring"
                      >
                        View raw evidence
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {scanHistory.length > 0 && (
              <div className="border-t border-line pt-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-muted">
                    <History size={13} /> Scan History ({scanHistory.length})
                  </h3>
                  <span className="font-mono text-[11px] text-ink-muted">Newest first</span>
                </div>
                <div className="divide-y divide-line rounded-lg border border-line bg-surface">
                  {scanHistory.slice(0, 20).map((entry) => {
                    const summary = describeCheck(
                      entry,
                      entry.evidence?.source,
                      hasFetchError(entry.evidence?.raw_payload),
                    );
                    const regressed = regressedRowIds.has(entry.id);
                    return (
                      <div key={entry.id} className="p-3 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-navy">
                            {entry.check_id} (v{entry.rule_version})
                          </span>
                          <div className="flex items-center gap-1.5">
                            {regressed && <Badge label="Failed since yesterday" tone="critical" />}
                            <Badge label={summary.label} tone={summary.tone} />
                          </div>
                        </div>
                        <p className="text-xs text-ink-secondary">{summary.reason}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-ink-muted tabular-nums">
                          <span>
                            {fmtDate(entry.evaluated_at)} ·{' '}
                            {entry.evidence?.account_repo_id ?? entry.evidence?.source ?? 'manual'}
                          </span>
                          <button
                            type="button"
                            onClick={() => openCheckEvidence(entry)}
                            className="font-sans text-xs font-semibold text-accent hover:underline"
                          >
                            View evidence
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      <Tabs<Tab>
        tabs={[
          { id: 'description', label: 'Description' },
          { id: 'guidance', label: 'Guidance' },
          { id: 'evidence', label: 'Evidence', badge: linkedEvidence.length },
          { id: 'tasks', label: 'Tasks', badge: linkedTasks.length },
          { id: 'notes', label: 'Notes & History' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'description' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy">
              <BookOpen size={14} stroke="currentColor" /> Description
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
              {control.description || 'No description provided.'}
            </p>
          </Card>

          <Card className="p-5 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-navy">
              Linked Risks ({linkedRisks.length})
            </div>
            {linkedRisks.length === 0 ? (
              <p className="text-xs text-ink-muted">No risks linked to this control yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {linkedRisks.map((rItem: any) => (
                  <li key={rItem.id} className="py-2">
                    <Link
                      to={`/risks/${rItem.id}`}
                      className="flex items-center justify-between gap-2 text-xs hover:text-accent"
                    >
                      <span className="truncate font-medium text-navy">{rItem.title}</span>
                      <Badge
                        label={rItem.severity}
                        tone={
                          rItem.severity === 'critical'
                            ? 'critical'
                            : rItem.severity === 'high'
                              ? 'warning'
                              : 'neutral'
                        }
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {tab === 'guidance' && (
        <Card className="p-5">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-navy">Implementation Guidance</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
            {control.guidance || 'No guidance provided.'}
          </p>
        </Card>
      )}

      {tab === 'evidence' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => navigate(`/evidence/upload?assessmentId=${assessmentId ?? ''}`)}>
              <Upload size={14} stroke="currentColor" /> Upload Evidence
            </Button>
          </div>
          {linkedEvidence.length === 0 && (
            <EmptyState
              icon={<FolderOpen size={22} />}
              title="No linked evidence"
              message="Upload evidence to demonstrate implementation of this control."
            />
          )}
          {linkedEvidence.map((e: any) => {
            const health = evidenceHealth(e.expiry_date);
            const auto = isAutomatedEvidence(e);
            return (
              <div
                key={e.id}
                className="flex w-full items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3"
              >
                <Link to={`/evidence/${e.id}`} className="flex min-w-0 flex-1 items-center gap-3 hover:text-accent">
                  <FileText size={16} className="shrink-0 text-navy" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-navy">{e.title}</div>
                    <div className="font-mono text-[11px] text-ink-muted tabular-nums">
                      {auto ? e.source : (e.type?.toUpperCase() ?? 'FILE')} · added {fmtDate(e.created_at)}
                    </div>
                  </div>
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  {e.file_path && !auto && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          setPreviewUrl(await signedEvidenceUrl(e.file_path));
                        } catch {
                          /* ignore */
                        }
                      }}
                      className="text-xs font-semibold text-accent hover:underline"
                    >
                      Preview
                    </button>
                  )}
                  {auto ? (
                    hasFetchError(e.raw_payload) ? (
                      <Badge label="FETCH FAILED" tone="critical" />
                    ) : (
                      <Badge label="Automated" tone="info" />
                    )
                  ) : (
                    <>
                      <Badge
                        label={e.status === 'approved' ? 'Approved' : e.status === 'rejected' ? 'Rejected' : e.status === 'expired' ? 'Expired' : 'Awaiting review'}
                        tone={e.status === 'approved' ? 'success' : e.status === 'rejected' || e.status === 'expired' ? 'critical' : 'info'}
                      />
                      <Badge label={healthLabel(health)} tone={healthTone(health)} />
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {previewUrl && (
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-4 py-2 text-xs font-semibold text-navy">
                Preview{' '}
                <button type="button" onClick={() => setPreviewUrl(null)} className="text-accent hover:underline">
                  Close
                </button>
              </div>
              <iframe src={previewUrl} title="Evidence preview" className="h-96 w-full" />
            </Card>
          )}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => navigate(`/tasks/new?assessmentId=${assessmentId ?? ''}`)}>
              <CheckSquare size={14} stroke="currentColor" /> Create Task
            </Button>
          </div>
          {linkedTasks.length === 0 && (
            <EmptyState
              icon={<CheckSquare size={22} />}
              title="No linked tasks"
              message="Create a remediation task for this control."
            />
          )}
          {linkedTasks.map((t: any) => (
            <Link
              key={t.id}
              to={`/tasks/${t.id}`}
              className={`flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3 hover:border-accent/50 focus-ring ${
                isOverdue(t.due_date) && t.status !== 'done' ? 'border-l-4 border-l-crimson' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-navy">
                  {cleanTaskText(t.title) || 'Untitled task'}
                </div>
                <div className="mt-1 flex gap-1.5">
                  <Badge label={taskLabel(t.status)} tone={taskTone(t.status)} />
                  <Badge label={t.priority} tone={priorityTone(t.priority)} />
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">{fmtDate(t.due_date)}</span>
            </Link>
          ))}
        </div>
      )}

      {tab === 'notes' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-navy">Implementation Notes</div>
            <Textarea
              rows={5}
              value={notes}
              disabled={!assessmentId || notesMut.isPending}
              onChange={(e) => {
                setNotes(e.target.value);
                setNotesDirty(true);
              }}
              placeholder="Add implementation notes, scope boundaries, or reviewer observations…"
            />
            <div className="flex items-center justify-between gap-3">
              {assessmentId && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={notesMut.isPending}
                  onClick={() => notesMut.mutate()}
                >
                  Save notes
                </Button>
              )}
              {notesSavedMsg && <span className="text-xs font-medium text-emerald">{notesSavedMsg}</span>}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-navy">Activity History</div>
            {(historyQ.data ?? []).length === 0 ? (
              <p className="text-xs text-ink-muted">No control activity recorded yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {(historyQ.data ?? []).map((h: any) => (
                  <li key={h.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <span className="text-ink-secondary">
                      <span className="font-semibold text-navy">{h.actor?.full_name ?? 'System'}</span>{' '}
                      {String(h.action ?? '').replace(/_/g, ' ')}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
                      {timeAgo(h.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* Control Owner Modal */}
      <Modal
        open={ownerModalOpen}
        onClose={() => setOwnerModalOpen(false)}
        title="Assign Control Owner"
      >
        <div className="max-h-80 space-y-2 overflow-y-auto thin-scroll">
          <button
            type="button"
            disabled={ownerMut.isPending}
            onClick={() => ownerMut.mutate(null)}
            className={`flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors focus-ring ${
              !control.ownerId
                ? 'border-accent bg-accent-light font-semibold text-accent-dark'
                : 'border-line bg-surface text-navy hover:bg-surface-subtle'
            }`}
          >
            <span>Unassigned</span>
          </button>
          {(membersQ.data ?? []).map((m: any) => {
            const selected = control.ownerId === m.user_id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={ownerMut.isPending}
                onClick={() => ownerMut.mutate(m.user_id)}
                className={`flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors focus-ring ${
                  selected
                    ? 'border-accent bg-accent-light text-accent-dark'
                    : 'border-line bg-surface text-navy hover:bg-surface-subtle'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold">
                    {m.profile?.full_name ?? m.profile?.email ?? 'Member'}
                  </div>
                  <div className="text-xs text-ink-muted capitalize">
                    {(m.role ?? 'staff').replace(/_/g, ' ')}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* Raw check evidence modal */}
      <Modal
        open={!!rawEvidenceModal}
        onClose={() => setRawEvidenceModal(null)}
        title="Raw check evidence"
        wide
      >
        {rawEvidenceModal && (
          <div className="space-y-3 text-xs">
            <div className="space-y-1 text-ink-secondary">
              <div>
                <span className="font-semibold text-navy">Check:</span>{' '}
                <span className="font-mono">
                  {rawEvidenceModal.check_id} (v{rawEvidenceModal.rule_version})
                </span>{' '}
                · Result: <span className="font-semibold">{rawSummary?.label}</span>
              </div>
              <div>{rawSummary?.metadata}</div>
              <div>
                <span className="font-semibold text-navy">Target:</span>{' '}
                <span className="font-mono">{rawEvidenceModal.evidence?.account_repo_id ?? '—'}</span>
              </div>
              <div className="break-all font-mono text-[11px] text-ink-muted">
                SHA-256: {rawEvidenceModal.evidence?.sha256_hash ?? '—'}
              </div>
            </div>
            <pre className="max-h-80 overflow-auto rounded-lg border border-line bg-surface-subtle p-3 font-mono text-[11px] text-ink thin-scroll">
              {JSON.stringify(stripSensitiveFields(rawEvidenceModal.evidence?.raw_payload ?? {}), null, 2)}
            </pre>
          </div>
        )}
      </Modal>
      <Modal open={naModalOpen} onClose={() => setNaModalOpen(false)} title={`Mark ${control.controlCode} not applicable`}>
        <div className="space-y-3">
          <p className="text-xs text-ink-secondary">
            Auditors ask why a control was excluded. Explain why it doesn’t apply to your organisation — for example
            “We do not process data of children; age gate blocks under-18 sign-ups.”
          </p>
          <Textarea
            label="Reason"
            value={naReason}
            onChange={(e) => setNaReason(e.target.value)}
            rows={3}
            autoFocus
          />
          {statusMut.isError && <p className="text-xs text-crimson">{(statusMut.error as Error)?.message}</p>}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setNaModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={naReason.trim().length < 10}
              loading={statusMut.isPending}
              onClick={() => statusMut.mutate({ status: 'not_applicable', reason: naReason.trim() })}
            >
              Mark not applicable
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
