import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, ChevronRight, FileSearch, CalendarClock, AlertTriangle, CheckSquare, UserPlus } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/States';
import { useCurrentOrg } from '@/hooks/useOrg';
import {
  fetchControls, fetchFrameworkStats, fetchMembers, fetchPendingEvidence, fetchTasks, syncReviewTasks, type ControlRow,
} from '@/services/api';
import { READINESS_LABEL, READINESS_TONE } from '@/lib/readiness';
import { fmtDate } from '@/lib/format';
import { reviewDueState } from '@/components/frameworks/ControlReviewCard';
import { REVIEWER_ROLES } from '@/components/evidence/EvidenceReviewPanel';
import { fetchPolicies } from '@/services/policies';

type OwnedControl = ControlRow & { frameworkId: string; frameworkName: string };
type Action = { control: OwnedControl; reason: string; rank: number; tone: 'critical' | 'warning' | 'info' | 'neutral' };

/** One place for each person to see what the compliance programme needs from them next. */
export function MyWorkPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const role = orgCtx?.role ?? 'staff';
  const isReviewer = REVIEWER_ROLES.has(role);
  const isAdmin = ['super_admin', 'org_admin', 'grc_analyst'].includes(role);
  const queryClient = useQueryClient();

  // Open tasks for reviews coming due (also runs daily on the server).
  useEffect(() => {
    if (!orgId) return;
    syncReviewTasks(orgId).then((n) => { if (n > 0) queryClient.invalidateQueries({ queryKey: ['tasks', orgId] }); });
  }, [orgId, queryClient]);

  const stats = useQuery({ queryKey: ['frameworkStats', orgId], queryFn: () => fetchFrameworkStats(orgId), enabled: !!orgId });
  const activated = (stats.data ?? []).filter((f: any) => f.activated);
  const controlQueries = useQueries({
    queries: activated.map((f: any) => ({
      queryKey: ['controls', orgId, f.id],
      queryFn: () => fetchControls(orgId, f.id),
      enabled: !!orgId,
    })),
  });
  const tasks = useQuery({ queryKey: ['tasks', orgId], queryFn: () => fetchTasks(orgId), enabled: !!orgId });
  const pending = useQuery({ queryKey: ['pendingEvidence', orgId], queryFn: () => fetchPendingEvidence(orgId), enabled: !!orgId && isReviewer });
  const isPolicyApprover = ['super_admin', 'org_admin', 'grc_analyst', 'management'].includes(role);
  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => fetchMembers(orgId), enabled: !!orgId && (isReviewer || isPolicyApprover) });
  const policies = useQuery({ queryKey: ['policies', orgId], queryFn: () => fetchPolicies(orgId).catch(() => []), enabled: !!orgId && isPolicyApprover });

  const allControls: OwnedControl[] = useMemo(() => controlQueries.flatMap((q, i) => {
    const f = activated[i] as any;
    return ((q.data?.controls ?? []) as ControlRow[]).map((c) => ({ ...c, frameworkId: f.id, frameworkName: f.name }));
  }), [controlQueries, activated]);

  const mine = allControls.filter((c) => c.ownerId === userId && c.readiness !== 'not_applicable');

  const actions: Action[] = useMemo(() => {
    const out: Action[] = [];
    for (const c of mine) {
      const due = reviewDueState(c.nextReviewDue);
      if (c.readiness === 'failing') out.push({ control: c, reason: 'Failing — fix the issue or its automated check', rank: 0, tone: 'critical' });
      else if (due === 'overdue') out.push({ control: c, reason: `Periodic review overdue (was due ${fmtDate(c.nextReviewDue!)})`, rank: 1, tone: 'critical' });
      else if (c.readiness === 'needs_evidence') out.push({ control: c, reason: 'Marked implemented — upload evidence that proves it', rank: 2, tone: 'warning' });
      else if (due === 'soon') out.push({ control: c, reason: `Periodic review due ${fmtDate(c.nextReviewDue!)}`, rank: 3, tone: 'warning' });
      else if (c.readiness === 'in_progress') out.push({ control: c, reason: 'In progress — finish implementing it', rank: 4, tone: 'info' });
      else if (c.readiness === 'not_started') out.push({ control: c, reason: 'Not started', rank: 5, tone: 'neutral' });
    }
    return out.sort((a, b) => a.rank - b.rank || a.control.controlCode.localeCompare(b.control.controlCode, undefined, { numeric: true }));
  }, [mine]);

  const awaitingMine = mine.filter((c) => c.readiness === 'awaiting_review').length;
  const myTasks = ((tasks.data ?? []) as any[])
    .filter((t) => t.assigned_to === userId && !['done', 'approved'].includes(t.status))
    .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'));

  const otherReviewers = ((members.data ?? []) as any[]).filter((m) => m.user_id !== userId && m.status === 'active' && REVIEWER_ROLES.has(m.role)).length;
  const toReview = (pending.data ?? []).filter((e) => e.owner_id !== userId || otherReviewers === 0);

  const otherApprovers = ((members.data ?? []) as any[]).filter((m) => m.user_id !== userId && m.status === 'active' && ['super_admin', 'org_admin', 'grc_analyst', 'management'].includes(m.role)).length;
  const policiesToApprove = (policies.data ?? []).filter((p) => {
    const v = p.versions?.[0] as any;
    return v?.status === 'submitted' && (v.authored_by !== userId || otherApprovers === 0);
  });

  const unownedByFramework = activated.map((f: any, i: number) => ({
    id: f.id, name: f.name,
    count: ((controlQueries[i]?.data?.controls ?? []) as ControlRow[]).filter((c) => !c.ownerId && c.readiness !== 'not_applicable').length,
  })).filter((f) => f.count > 0);

  const loading = stats.isLoading || controlQueries.some((q) => q.isLoading);
  const controlLink = (c: OwnedControl) => `/frameworks/${c.frameworkId}/controls/${c.controlId}`;

  return (
    <div className="space-y-5">
      <div className="border-b border-line pb-5">
        <h1 className="flex items-center gap-2 font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
          <ClipboardList size={24} /> My Work
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">What the compliance programme needs from you next, across every activated framework.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Controls you own" value={mine.length} />
        <Stat label="Need action" value={actions.filter((a) => a.rank <= 3).length} tone={actions.some((a) => a.rank <= 1) ? 'critical' : actions.some((a) => a.rank <= 3) ? 'warning' : undefined} />
        <Stat label="Evidence to review" value={isReviewer ? toReview.length : '—'} tone={isReviewer && toReview.length ? 'warning' : undefined} />
        <Stat label="Your open tasks" value={myTasks.length} />
      </div>

      {loading ? <Skeleton className="h-64 w-full" /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader title="Your controls" subtitle={awaitingMine ? `${awaitingMine} more ${awaitingMine === 1 ? 'is' : 'are'} waiting for a reviewer to approve the evidence.` : 'Most urgent first.'} action={<AlertTriangle size={17} className="text-ink-muted" />} />
              {actions.length === 0 ? (
                <CardBody className="text-sm text-ink-secondary">
                  {mine.length === 0 ? 'You don’t own any controls yet. An administrator can assign owners from a framework’s controls page.' : 'Nothing needs your attention. Every control you own is verified and its reviews are up to date.'}
                </CardBody>
              ) : (
                <ul className="divide-y divide-line">
                  {actions.slice(0, 40).map((a) => (
                    <li key={`${a.control.frameworkId}-${a.control.controlId}`}>
                      <Link to={controlLink(a.control)} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-subtle/40">
                        <span className="w-28 shrink-0 font-mono text-xs font-semibold text-navy">{a.control.controlCode}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-navy">{a.control.title}</span>
                          <span className="block truncate text-[11px] text-ink-muted">{a.control.frameworkName} · {a.reason}</span>
                        </span>
                        <Badge label={READINESS_LABEL[a.control.readiness]} tone={a.tone === 'neutral' ? READINESS_TONE[a.control.readiness] : a.tone} />
                        <ChevronRight size={15} className="text-ink-muted" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {isReviewer && (
              <Card>
                <CardHeader title="Evidence waiting for your review" subtitle="Uploaded evidence counts as proof only after someone other than the uploader approves it." action={<FileSearch size={17} className="text-ink-muted" />} />
                {toReview.length === 0 ? (
                  <CardBody className="text-sm text-ink-secondary">Nothing to review.</CardBody>
                ) : (
                  <ul className="divide-y divide-line">
                    {toReview.slice(0, 30).map((e) => (
                      <li key={e.id}>
                        <Link to={`/evidence/${e.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-subtle/40">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-navy">{e.title}</span>
                            <span className="block truncate text-[11px] text-ink-muted">
                              Uploaded {fmtDate(e.created_at)}{e.uploader?.full_name ? ` by ${e.uploader.full_name}` : ''} · linked to {e.links?.length ?? 0} control{(e.links?.length ?? 0) === 1 ? '' : 's'}
                            </span>
                          </span>
                          <Badge label="Review" tone="info" />
                          <ChevronRight size={15} className="text-ink-muted" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader title="Your tasks" action={<CheckSquare size={17} className="text-ink-muted" />} />
              {myTasks.length === 0 ? (
                <CardBody className="text-sm text-ink-secondary">No open tasks.</CardBody>
              ) : (
                <ul className="divide-y divide-line">
                  {myTasks.slice(0, 12).map((t) => {
                    const overdue = t.due_date && new Date(`${t.due_date}T23:59:59`) < new Date();
                    return (
                      <li key={t.id}>
                        <Link to={`/tasks/${t.id}`} className="block px-5 py-2.5 hover:bg-surface-subtle/40">
                          <span className="block truncate text-sm text-navy">{t.title}</span>
                          <span className={`flex items-center gap-1 text-[11px] ${overdue ? 'text-crimson' : 'text-ink-muted'}`}>
                            <CalendarClock size={11} /> {t.due_date ? `${overdue ? 'Overdue · ' : 'Due '}${fmtDate(t.due_date)}` : 'No due date'}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            {policiesToApprove.length > 0 && (
              <Card>
                <CardHeader title="Policies waiting for your approval" action={<FileSearch size={17} className="text-ink-muted" />} />
                <ul className="divide-y divide-line">
                  {policiesToApprove.map((p) => (
                    <li key={p.id}>
                      <Link to={`/policies/${p.template_key}`} className="flex items-center justify-between px-5 py-2.5 text-sm hover:bg-surface-subtle/40">
                        <span className="truncate text-navy">{p.title}</span>
                        <span className="font-mono text-xs text-ink-muted">v{p.versions?.[0]?.version}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {isAdmin && unownedByFramework.length > 0 && (
              <Card>
                <CardHeader title="Controls without an owner" action={<UserPlus size={17} className="text-ink-muted" />} />
                <ul className="divide-y divide-line">
                  {unownedByFramework.map((f) => (
                    <li key={f.id}>
                      <Link to={`/frameworks/${f.id}`} className="flex items-center justify-between px-5 py-2.5 text-sm hover:bg-surface-subtle/40">
                        <span className="text-navy">{f.name}</span>
                        <span className="font-mono text-xs text-amber-dark">{f.count} unowned</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <CardBody className="pt-0 text-[11px] text-ink-muted">Open a framework and use “Owners” to assign them in bulk.</CardBody>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: 'warning' | 'critical' }) {
  const color = tone === 'critical' ? 'text-crimson' : tone === 'warning' ? 'text-amber' : 'text-navy';
  return (
    <Card className="p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
    </Card>
  );
}
