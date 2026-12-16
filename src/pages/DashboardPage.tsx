import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Plus, Upload, Activity, ChevronRight, Bot, Shield, SlidersHorizontal } from 'lucide-react';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';
import { StackedBar } from '@/components/ui/Charts';
import { AegisMark } from '@/components/brand/AegisMark';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchFrameworkStats, fetchRisks, fetchTasks, fetchActivity, fetchEvidence } from '@/services/api';
import { fetchAgentActions } from '@/services/agents';
import { evidenceHealth, severityLabel, timeAgo, taskLabel } from '@/lib/format';

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-32" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>
      <Skeleton className="h-56 w-full rounded-hero" />
      <Skeleton className="h-24 w-full rounded-card" />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Skeleton className="h-64 xl:col-span-2" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { data: orgCtx, isLoading: orgLoading, isError: orgError } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const navigate = useNavigate();

  const [hoveredFrameworkId, setHoveredFrameworkId] = useState<string | null>(null);

  const enabled = !!orgId;
  const stats = useQuery({ queryKey: ['frameworkStats', orgId], queryFn: () => fetchFrameworkStats(orgId), enabled });
  const risks = useQuery({ queryKey: ['risks', orgId], queryFn: () => fetchRisks(orgId), enabled });
  const tasks = useQuery({ queryKey: ['tasks', orgId], queryFn: () => fetchTasks(orgId), enabled });
  const evidence = useQuery({ queryKey: ['evidence', orgId], queryFn: () => fetchEvidence(orgId), enabled });
  const activity = useQuery({ queryKey: ['activity', orgId], queryFn: () => fetchActivity(orgId), enabled });
  const agentActions = useQuery({ queryKey: ['agentActions', orgId], queryFn: () => fetchAgentActions(orgId), enabled });

  const pendingAgentActions = useMemo(
    () => (agentActions.data ?? []).filter((a: any) => a.status === 'pending').length,
    [agentActions.data],
  );

  const data = useMemo(() => {
    const frameworks = (stats.data ?? []) as any[];
    const activated = frameworks.filter((f) => f.activated);
    const scored = activated.filter((f) => f.total > 0);
    const avgScore = scored.length
      ? Math.round(scored.reduce((sum, f) => sum + (f.score ?? 0), 0) / scored.length)
      : 0;
    const totalControls = activated.reduce((sum, f) => sum + (f.applicable ?? 0), 0);
    const totalImplemented = activated.reduce((sum, f) => sum + (f.verified ?? 0), 0);

    const allRisks = (risks.data ?? []) as any[];
    const openRisks = allRisks.filter((r) => r.status !== 'closed');
    const countSev = (s: string) => openRisks.filter((r) => r.severity === s).length;

    const allTasks = (tasks.data ?? []) as any[];
    const myOpenTasks = allTasks.filter(
      (t) => t.status !== 'done' && t.status !== 'approved' && (!t.assigned_to || t.assigned_to === userId),
    );

    const allEvidence = (evidence.data ?? []) as any[];
    const expiring = allEvidence.filter((e) => {
      const h = evidenceHealth(e.expiry_date);
      return h === 'expiring' || h === 'expired';
    });

    return {
      activated,
      avgScore,
      totalControls,
      totalImplemented,
      openRisks,
      myOpenTasks,
      expiring,
      severity: {
        critical: countSev('critical'),
        high: countSev('high'),
        medium: countSev('medium'),
        low: countSev('low'),
      },
    };
  }, [stats.data, risks.data, tasks.data, evidence.data, userId]);

  if (orgLoading) return <DashboardSkeleton />;

  if (orgError) {
    return (
      <Card>
        <CardBody className="py-12 text-center">
          <p className="text-sm font-semibold text-navy">Could not load your workspace</p>
          <p className="mt-1 text-xs text-ink-muted">Check your connection and try again.</p>
          <Button className="mt-4" size="sm" onClick={() => window.location.reload()}>
            Retry
          </Button>
        </CardBody>
      </Card>
    );
  }

  const todayFormatted = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const activeFrameworkFocus = hoveredFrameworkId
    ? data.activated.find((f) => f.id === hoveredFrameworkId) ?? null
    : null;

  const heroScore = activeFrameworkFocus ? activeFrameworkFocus.score ?? 0 : data.avgScore;
  const heroSupporting = activeFrameworkFocus
    ? `${activeFrameworkFocus.name}: ${activeFrameworkFocus.verified} of ${activeFrameworkFocus.applicable} applicable controls verified`
    : data.activated.length > 0
      ? `Across ${data.activated.length} active ${data.activated.length === 1 ? 'framework' : 'frameworks'}, ${data.totalImplemented} of ${data.totalControls} applicable controls verified with evidence`
      : 'No frameworks activated yet. Activate a framework to begin measuring readiness.';

  const recentActivity = (activity.data ?? []).slice(0, 6) as any[];
  const upcomingTasks = data.myOpenTasks.slice(0, 5);

  // Leading framework receives the single brand accent highlight when none is hovered
  const leadingId = data.activated[0]?.id ?? null;

  return (
    <div className="space-y-6">
      {/* Step 2: Brand & plain header (title, date, one-line status) */}
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-muted">
            <AegisMark size={14} className="text-navy" />
            <span className="font-medium text-navy">{orgCtx?.org?.name ?? 'AEGIS Workspace'}</span>
            <span aria-hidden>·</span>
            <span>{todayFormatted}</span>
          </div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            Compliance posture
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {data.activated.length} active {data.activated.length === 1 ? 'framework' : 'frameworks'},{' '}
            {data.openRisks.length} open {data.openRisks.length === 1 ? 'risk' : 'risks'},{' '}
            {data.expiring.length} evidence {data.expiring.length === 1 ? 'item' : 'items'} needing attention.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => navigate('/evidence/upload')}>
            <Upload size={14} stroke="currentColor" /> Upload evidence
          </Button>
          <Button
            size="sm"
            className="bg-accent hover:bg-accent-dark"
            onClick={() => navigate('/risks/new')}
          >
            <Plus size={14} stroke="currentColor" /> Add risk
          </Button>
        </div>
      </div>

      {/* Step 4 & 5: Single Hero on Frosted Archival Material over hairline grid + blurred mark */}
      <section
        aria-label="Compliance readiness score"
        className="relative overflow-hidden rounded-hero border border-line bg-surface-subtle/70 p-1 hairline-grid"
      >
        <div className="hero-material relative overflow-hidden p-6 sm:p-8">
          {/* Oversized blurred AEGIS mark tucked inside the hero surface */}
          <AegisMark
            size={230}
            className="pointer-events-none absolute -right-6 -top-8 text-accent opacity-[0.14] blur-[22px]"
          />

          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-xl">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-ink-muted">
                {activeFrameworkFocus ? `${activeFrameworkFocus.name} readiness` : 'Overall readiness'}
              </p>
              <div className="mt-2 flex items-baseline gap-3">
                <AnimatedNumber
                  value={heroScore}
                  suffix="%"
                  animateOnMount
                  className="font-display text-5xl font-light tracking-[-0.03em] text-navy sm:text-6xl"
                  ariaLabel={`Compliance readiness score ${heroScore} percent`}
                />
                {data.activated.length > 0 && (
                  <span className="text-xs font-medium text-ink-muted tabular-nums">
                    {heroScore >= 70 ? 'On track' : heroScore >= 40 ? 'In progress' : 'Needs focus'}
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm text-ink-secondary">{heroSupporting}</p>
            </div>

            {/* Step 6: Logo-shape motif (chamfered pillars) carrying framework readiness */}
            {data.activated.length > 0 ? (
              <div className="flex flex-col items-start gap-2 lg:items-end">
                <div
                  className="flex items-end gap-2.5"
                  role="list"
                  aria-label="Framework readiness breakdown"
                  onMouseLeave={() => setHoveredFrameworkId(null)}
                >
                  {data.activated.slice(0, 8).map((f) => {
                    const pct = Math.max(8, Math.min(100, Math.round(f.score ?? 0)));
                    const highlighted = activeFrameworkFocus
                      ? activeFrameworkFocus.id === f.id
                      : f.id === leadingId;
                    return (
                      <Link
                        key={f.id}
                        to={`/frameworks/${f.id}`}
                        role="listitem"
                        onMouseEnter={() => setHoveredFrameworkId(f.id)}
                        onFocus={() => setHoveredFrameworkId(f.id)}
                        onBlur={() => setHoveredFrameworkId(null)}
                        aria-label={`${f.name}: ${f.score ?? 0}% (${f.verified}/${f.applicable} controls verified)`}
                        className="group flex flex-col items-center gap-1.5 focus-ring"
                      >
                        <span className="font-mono text-[11px] font-medium text-ink-muted tabular-nums group-hover:text-navy">
                          {f.score ?? 0}%
                        </span>
                        {/* Chamfered pillar track echoing AegisMark top bevel */}
                        <span
                          className="relative flex h-20 w-7 items-end overflow-hidden bg-surface-subtle transition-colors sm:w-8"
                          style={{ clipPath: 'polygon(0 10%, 100% 0, 100% 100%, 0 100%)' }}
                        >
                          <span
                            className={`w-full transition-all duration-300 ${
                              highlighted ? 'bg-accent' : 'bg-navy/25 group-hover:bg-navy/45'
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        </span>
                        <span className="max-w-[56px] truncate text-[11px] font-medium text-ink-secondary group-hover:text-navy">
                          {f.name}
                        </span>
                      </Link>
                    );
                  })}
                </div>
                <p className="text-[11px] text-ink-muted">
                  Hover or focus a pillar to inspect framework controls
                </p>
              </div>
            ) : (
              <div>
                <Button size="sm" onClick={() => navigate('/frameworks')}>
                  Browse frameworks
                </Button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Quiet secondary metrics strip (replaces 4 heavy equal-weight KPI boxes) */}
      <div className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface sm:divide-y-0 lg:grid-cols-5 lg:divide-x">
        {[
          {
            label: 'Active frameworks',
            value: data.activated.length,
            hint: `Avg ${data.avgScore}% implemented`,
            to: '/frameworks',
          },
          {
            label: 'Open risks',
            value: data.openRisks.length,
            hint: `${data.severity.critical} critical · ${data.severity.high} high`,
            to: '/risks',
          },
          {
            label: 'My open tasks',
            value: data.myOpenTasks.length,
            hint: 'Assigned to you',
            to: '/tasks',
          },
          {
            label: 'Evidence expiring',
            value: data.expiring.length,
            hint: 'Expired or due within 30d',
            to: '/evidence',
          },
          {
            label: 'Agent reviews',
            value: pendingAgentActions,
            hint: 'Pending approval',
            to: '/agents',
          },
        ].map((item) => (
          <Link
            key={item.label}
            to={item.to}
            className="group flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-surface-subtle/40"
          >
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink-secondary">{item.label}</p>
              <p className="mt-1 font-display text-2xl font-normal tracking-tight text-navy tabular-nums">
                <AnimatedNumber value={item.value} />
              </p>
              <p className="mt-0.5 truncate text-xs text-ink-muted">{item.hint}</p>
            </div>
            <ArrowUpRight size={15} className="shrink-0 text-ink-muted transition-colors group-hover:text-navy" />
          </Link>
        ))}
      </div>

      {/* Frameworks ledger + Risk summary */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Active frameworks"
            subtitle="Control implementation across activated standards"
            action={
              <Link to="/frameworks" className="text-xs font-semibold text-accent hover:underline">
                View all
              </Link>
            }
          />
          <CardBody className="p-0">
            {stats.isLoading ? (
              <div className="space-y-3 px-5 pb-5">
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-11 w-full" />
              </div>
            ) : data.activated.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-semibold text-navy">No frameworks activated yet</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Activate ISO 27001, SOC 2, NIST CSF and more to start tracking compliance.
                </p>
                <Button size="sm" className="mt-4" onClick={() => navigate('/frameworks')}>
                  Browse frameworks
                </Button>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {data.activated.slice(0, 6).map((f) => (
                  <li key={f.id}>
                    <Link
                      to={`/frameworks/${f.id}`}
                      className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-surface-subtle/35"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-navy">{f.name}</p>
                        <p className="text-xs text-ink-muted tabular-nums">
                          {f.verified} of {f.applicable} controls verified{f.needsEvidence ? ` · ${f.needsEvidence} need evidence` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className={`text-xs font-medium ${
                            f.score >= 70
                              ? 'text-emerald'
                              : f.score >= 40
                                ? 'text-amber'
                                : 'text-crimson'
                          }`}
                        >
                          {f.score >= 70 ? 'On track' : f.score >= 40 ? 'In progress' : 'At risk'}
                        </span>
                        <span className="w-10 text-right font-mono text-sm font-medium text-navy tabular-nums">
                          {f.score ?? 0}%
                        </span>
                        <ChevronRight size={14} className="text-ink-muted" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Risk exposure"
            subtitle="Open risks by severity"
            action={
              <Link to="/risks" className="text-xs font-semibold text-accent hover:underline">
                Register
              </Link>
            }
          />
          <CardBody className="space-y-5">
            {risks.isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-24" />
                <Skeleton className="h-4 w-full" />
              </div>
            ) : (
              <>
                <div className="flex items-end justify-between">
                  <div>
                    <p className="font-display text-3xl font-normal text-navy tabular-nums">
                      <AnimatedNumber value={data.openRisks.length} />
                    </p>
                    <p className="text-xs text-ink-muted">open risks</p>
                  </div>
                  <Badge
                    label={data.severity.critical > 0 ? `${data.severity.critical} critical` : 'No critical'}
                    tone={data.severity.critical > 0 ? 'critical' : 'success'}
                  />
                </div>
                <StackedBar
                  segments={[
                    { label: 'Critical', value: data.severity.critical, color: 'crimson' },
                    { label: 'High', value: data.severity.high, color: 'amber' },
                    { label: 'Medium', value: data.severity.medium, color: '#0C5E7B' },
                    { label: 'Low', value: data.severity.low, color: 'emerald' },
                  ]}
                />
              </>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Agent Control Room */}
      <Card>
        <CardHeader
          title="Agent control room"
          subtitle="Agents inspect evidence and risks, map pentest findings, and wait for your approval before applying changes."
          action={
            pendingAgentActions > 0 ? (
              <Badge label={`${pendingAgentActions} pending`} tone="critical" />
            ) : (
              <Badge label="Queue clear" tone="neutral" />
            )
          }
        />
        <CardBody>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              {
                label: 'Agent inbox',
                desc: 'Review proposed evidence matches and risk assessments',
                Icon: Bot,
                to: '/agents',
                badge: pendingAgentActions > 0 ? `${pendingAgentActions} waiting` : undefined,
              },
              {
                label: 'Pentest',
                desc: 'Engagements, findings import, and retesting',
                Icon: Shield,
                to: '/pentest',
              },
              {
                label: 'What-If simulator',
                desc: 'Model control failures, expiry, and new frameworks',
                Icon: SlidersHorizontal,
                to: '/simulator',
              },
            ].map(({ label, desc, Icon, to, badge }) => (
              <Link
                key={to}
                to={to}
                className="group flex items-start justify-between gap-3 rounded-lg border border-line bg-canvas/70 px-4 py-3.5 transition-colors hover:border-accent/50 hover:bg-surface focus-ring"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Icon size={16} stroke="currentColor" className="shrink-0 text-navy group-hover:text-accent" />
                    <span className="text-sm font-semibold text-navy">{label}</span>
                    {badge && <Badge label={badge} tone="critical" />}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">{desc}</p>
                </div>
                <ArrowUpRight size={15} className="mt-0.5 shrink-0 text-ink-muted group-hover:text-accent" />
              </Link>
            ))}
          </div>
        </CardBody>
      </Card>

      {/* Tasks + activity */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Open assignments"
            subtitle="Tasks assigned to you"
            action={
              <Link to="/tasks" className="text-xs font-semibold text-accent hover:underline">
                All tasks
              </Link>
            }
          />
          <CardBody className="p-0">
            {tasks.isLoading ? (
              <div className="space-y-2.5 px-5 pb-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : upcomingTasks.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-ink-muted">No open tasks assigned to you.</p>
            ) : (
              <ul className="divide-y divide-line">
                {upcomingTasks.map((t) => (
                  <li key={t.id}>
                    <Link
                      to={`/tasks/${t.id}`}
                      className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-subtle/35"
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          t.priority === 'critical'
                            ? 'bg-crimson'
                            : t.priority === 'high'
                              ? 'bg-amber2'
                              : 'bg-navy/40'
                        }`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-navy">{t.title}</span>
                        <span className="block text-xs text-ink-muted tabular-nums">
                          {taskLabel(t.status)} · due {t.due_date ? new Date(t.due_date).toLocaleDateString('en-GB') : '—'}
                        </span>
                      </span>
                      <ChevronRight size={14} className="text-ink-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Recent activity"
            subtitle="Workspace audit trail"
            action={
              <Link to="/audit-log" className="text-xs font-semibold text-accent hover:underline">
                Audit log
              </Link>
            }
          />
          <CardBody className="p-0">
            {activity.isLoading ? (
              <div className="space-y-2.5 px-5 pb-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Activity size={20} className="mx-auto text-ink-muted" />
                <p className="mt-2 text-xs text-ink-muted">No activity recorded yet.</p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {recentActivity.map((a) => (
                  <li key={a.id} className="flex items-start justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm text-ink-secondary">
                        <span className="font-medium text-navy">{a.actor?.full_name ?? 'System'}</span>{' '}
                        {String(a.action ?? '').replace(/_/g, ' ')}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {a.resource_type ?? 'item'}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
                      {timeAgo(a.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Risk severity legend helper for screen readers */}
      <p className="sr-only">
        Open risk severities: {severityLabel('critical')} {data.severity.critical}, {severityLabel('high')}{' '}
        {data.severity.high}, {severityLabel('medium')} {data.severity.medium}, {severityLabel('low')}{' '}
        {data.severity.low}.
      </p>
    </div>
  );
}
