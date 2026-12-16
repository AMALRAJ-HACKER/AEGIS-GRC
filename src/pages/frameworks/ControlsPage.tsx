import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, ListChecks, ChevronRight, ShieldCheck, ArrowUpDown, Download } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { ComplianceRing } from '@/components/ui/Charts';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { SortableList } from '@/components/motion/SortableList';
import { ExpandingActionButton } from '@/components/motion/ExpandingActionButton';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchControls, fetchFrameworkStats } from '@/services/api';
import { exportAuditReport } from '@/services/auditReport';
import { READINESS_LABEL, READINESS_TONE, type Readiness } from '@/lib/readiness';
import { isAnalyst } from '@/lib/permissions';
import { ScopeModal } from '@/components/frameworks/ScopeModal';
import { BulkOwnerModal } from '@/components/frameworks/BulkOwnerModal';

type Filter = 'all' | Readiness;

type SortBy = 'code' | 'status';

const READINESS_RANK: Record<Readiness, number> = {
  failing: 0,
  needs_evidence: 1,
  awaiting_review: 2,
  in_progress: 3,
  not_started: 4,
  verified: 5,
  not_applicable: 6,
};

const byCode = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

export function ControlsPage() {
  const { frameworkId } = useParams();
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const orgName = orgCtx?.org?.name ?? 'Workspace';
  const navigate = useNavigate();

  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('code');
  const [packBusy, setPackBusy] = useState(false);
  const [packError, setPackError] = useState<string | null>(null);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [ownersOpen, setOwnersOpen] = useState(false);
  const role = orgCtx?.role ?? 'staff';

  const stats = useQuery({
    queryKey: ['frameworkStats', orgId],
    queryFn: () => fetchFrameworkStats(orgId),
    enabled: !!orgId && !frameworkId,
  });

  const controlsQuery = useQuery({
    queryKey: ['controls', orgId, frameworkId],
    queryFn: () => fetchControls(orgId, frameworkId as string),
    enabled: !!orgId && !!frameworkId,
  });

  const controls = (controlsQuery.data?.controls ?? []) as any[];
  const framework = controlsQuery.data?.framework as any;

  const counts = useMemo(() => {
    const base: Record<Filter, number> = {
      all: controls.length, verified: 0, needs_evidence: 0, awaiting_review: 0, failing: 0, in_progress: 0, not_started: 0, not_applicable: 0,
    };
    controls.forEach((c) => { base[c.readiness as Readiness] += 1; });
    return base;
  }, [controls]);
  // Same rule as lib/readiness summarizeReadiness: verified / applicable.
  const summary = { applicable: controls.length - counts.not_applicable };
  const score = summary.applicable ? Math.round((counts.verified / summary.applicable) * 100) : 0;

  const visible = useMemo(() => {
    let list = controls;
    if (filter !== 'all') list = list.filter((c) => c.readiness === filter);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((c) =>
        `${c.controlCode} ${c.title} ${c.category} ${c.ownerName ?? ''}`.toLowerCase().includes(needle),
      );
    }
    if (sortBy === 'status') {
      return [...list].sort(
        (a, b) => (READINESS_RANK[a.readiness as Readiness] ?? 9) - (READINESS_RANK[b.readiness as Readiness] ?? 9) || byCode(a.controlCode, b.controlCode),
      );
    }
    return [...list].sort((a, b) => byCode(String(a.controlCode), String(b.controlCode)));
  }, [controls, filter, q, sortBy]);

  if (!frameworkId) {
    const activated = ((stats.data ?? []) as any[]).filter((f) => f.activated);

    if (stats.isLoading) {
      return (
        <div className="space-y-4" aria-busy="true" aria-label="Loading controls">
          <Skeleton className="h-8 w-40" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="border-b border-line pb-5">
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">Controls</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Pick an activated framework to review and update its controls.
          </p>
        </div>

        {activated.length === 0 ? (
          <EmptyState
            icon={<ListChecks size={22} stroke="currentColor" />}
            title="No controls to show yet"
            message="Activate a framework first — its controls will appear here automatically."
            action={
              <Button size="sm" onClick={() => navigate('/frameworks')}>
                Browse frameworks
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {activated.map((f) => (
              <Link
                key={f.id}
                to={`/frameworks/${f.id}`}
                className="flex items-center gap-4 rounded-card border border-line bg-surface p-5 transition-colors hover:border-accent/50 focus-ring"
              >
                <ComplianceRing score={f.score ?? 0} size={56} />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold text-navy">{f.name}</h3>
                  <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                    {f.verified}/{f.applicable} verified{f.needsEvidence ? ` · ${f.needsEvidence} need evidence` : ''}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-secondary">{f.category}</p>
                </div>
                <ChevronRight size={16} className="text-ink-muted" />
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (controlsQuery.isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading framework controls">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (controlsQuery.isError) {
    return (
      <Card>
        <CardBody className="py-12 text-center">
          <p className="text-sm font-semibold text-navy">Could not load controls</p>
          <p className="mt-1 text-xs text-ink-muted">Please try again.</p>
          <Button className="mt-4" size="sm" onClick={() => controlsQuery.refetch()}>
            Retry
          </Button>
        </CardBody>
      </Card>
    );
  }

  const exportPack = async () => {
    if (!orgId || !frameworkId || packBusy) return;
    setPackBusy(true);
    try {
      setPackError(null);
      await exportAuditReport({
        orgId, orgName, frameworkId, format: 'html',
        generatedBy: (orgCtx?.profile as any)?.full_name || (orgCtx?.profile as any)?.email || 'Unknown user',
      });
    } catch (e: any) {
      setPackError(e?.message || 'Could not build the report.');
    } finally {
      setPackBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <nav className="mb-1 flex items-center gap-1 text-xs text-ink-muted">
            <Link to="/frameworks" className="hover:text-accent">
              Frameworks
            </Link>
            <ChevronRight size={12} />
            <span className="text-navy">{framework?.name ?? 'Controls'}</span>
          </nav>
          <h1 className="flex items-center gap-2 font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            <ShieldCheck size={22} className="text-navy" />
            {framework?.name ?? 'Controls'}
          </h1>
          <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
            <AnimatedNumber value={counts.verified} /> of {summary.applicable} applicable controls verified
            {counts.not_applicable > 0 && ` · ${counts.not_applicable} not applicable`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {isAnalyst(role) && controls.length > 0 && (
            <Button size="sm" variant="secondary" onClick={() => setOwnersOpen(true)} title="Assign one owner to many controls">
              Owners{controls.filter((c) => !c.ownerId && c.readiness !== 'not_applicable').length ? ` (${controls.filter((c) => !c.ownerId && c.readiness !== 'not_applicable').length} unowned)` : ''}
            </Button>
          )}
          {framework?.support_level === 'core' && (
            <Button size="sm" variant="secondary" onClick={() => setScopeOpen(true)} title="Choose which optional parts of this framework apply">
              Scope
            </Button>
          )}
          <ExpandingActionButton
            icon={<Download size={15} stroke="currentColor" />}
            label="Auditor report"
            primary
            disabled={packBusy}
            onClick={exportPack}
          />
          <ComplianceRing
            score={score}
            size={56}
            label="score"
          />
        </div>
      </div>

      {packError && (
        <div role="alert" className="rounded-lg border border-crimson/30 bg-crimson-light px-3.5 py-2.5 text-xs text-crimson">{packError}</div>
      )}

      <TabIndicator<Filter>
        tabs={[
          { id: 'all', label: 'All', badge: counts.all },
          { id: 'verified', label: 'Verified', badge: counts.verified },
          { id: 'needs_evidence', label: 'Needs evidence', badge: counts.needs_evidence },
          { id: 'awaiting_review', label: 'Awaiting review', badge: counts.awaiting_review },
          { id: 'failing', label: 'Failing', badge: counts.failing },
          { id: 'in_progress', label: 'In progress', badge: counts.in_progress },
          { id: 'not_started', label: 'Not started', badge: counts.not_started },
          { id: 'not_applicable', label: 'N/A', badge: counts.not_applicable },
        ]}
        active={filter}
        onChange={setFilter}
        ariaLabel="Filter controls by status"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by code, title, category, or owner…"
            className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-ring"
          />
        </div>
        <div className="flex items-center gap-2 text-xs">
          <ArrowUpDown size={13} className="text-ink-muted" />
          <TabIndicator<SortBy>
            tabs={[
              { id: 'code', label: 'Control ID' },
              { id: 'status', label: 'Readiness' },
            ]}
            active={sortBy}
            onChange={setSortBy}
            variant="pill"
            ariaLabel="Sort controls"
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<ListChecks size={22} stroke="currentColor" />}
          title="No controls match"
          message="Adjust the filters or search term to see more controls."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[120px_1fr_140px_120px_130px_32px] gap-4 border-b border-line bg-surface-subtle/50 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted md:grid">
            <span>Control</span>
            <span>Title</span>
            <span>Category</span>
            <span>Owner</span>
            <span>Readiness</span>
            <span />
          </div>
          <SortableList
            items={visible}
            keyExtractor={(c) => c.controlId}
            className="divide-y divide-line"
            renderItem={(c) => (
              <Link
                to={`/frameworks/${frameworkId}/controls/${c.controlId}`}
                className="grid grid-cols-1 items-center gap-2 px-5 py-3.5 transition-colors hover:bg-surface-subtle/40 md:grid-cols-[120px_1fr_140px_120px_130px_32px] md:gap-4"
              >
                <span className="font-mono text-xs font-semibold text-navy">{c.controlCode}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-navy">{c.title}</span>
                  <span className="block truncate text-[11px] text-ink-muted md:hidden">{c.category}</span>
                </span>
                <span className="hidden truncate text-xs text-ink-secondary md:block">{c.category}</span>
                <span className="hidden truncate text-xs text-ink-muted md:block">{c.ownerName ?? 'Unassigned'}</span>
                <span>
                  <Badge label={READINESS_LABEL[c.readiness as Readiness]} tone={READINESS_TONE[c.readiness as Readiness]} />
                  {c.readiness !== 'not_applicable' && (
                    <span className="ml-1.5 font-mono text-[10px] text-ink-muted tabular-nums" title="Current evidence linked">
                      {c.currentEvidenceCount} ev
                    </span>
                  )}
                  {c.automatedStatus && (
                    <span
                      title={c.automatedStatus === 'passing' ? 'Automated checks passing' : c.automatedStatus === 'failing' ? 'An automated check is failing' : 'Some automated checks could not be evaluated'}
                      className={`ml-1.5 text-[10px] font-semibold uppercase tracking-wide ${c.automatedStatus === 'passing' ? 'text-emerald' : c.automatedStatus === 'failing' ? 'text-crimson' : 'text-ink-muted'}`}
                    >
                      Auto
                    </span>
                  )}
                </span>
                <ChevronRight size={15} className="hidden text-ink-muted md:block" />
              </Link>
            )}
          />
        </Card>
      )}
      {framework && (
        <ScopeModal
          open={scopeOpen}
          onClose={() => setScopeOpen(false)}
          orgId={orgId}
          frameworkId={framework.id}
          frameworkName={framework.name}
          canEdit={isAnalyst(role)}
        />
      )}
      {ownersOpen && (
        <BulkOwnerModal open onClose={() => setOwnersOpen(false)} controls={controls} frameworkName={framework?.name ?? ''} />
      )}
    </div>
  );
}
