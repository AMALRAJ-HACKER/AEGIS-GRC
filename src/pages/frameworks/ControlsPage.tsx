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
import { exportFrameworkEvidencePack } from '@/services/evidencePackExport';
import { controlLabel, controlTone } from '@/lib/format';

type Filter =
  | 'all'
  | 'implemented'
  | 'in_progress'
  | 'not_started'
  | 'needs_review'
  | 'non_compliant'
  | 'not_applicable';

type SortBy = 'code' | 'status';

const STATUS_RANK: Record<string, number> = {
  non_compliant: 0,
  needs_review: 1,
  in_progress: 2,
  not_started: 3,
  implemented: 4,
  not_applicable: 5,
};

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
    const base: Record<string, number> = {
      all: controls.length,
      implemented: 0,
      in_progress: 0,
      not_started: 0,
      needs_review: 0,
      non_compliant: 0,
      not_applicable: 0,
    };
    controls.forEach((c) => {
      base[c.status] = (base[c.status] ?? 0) + 1;
    });
    return base;
  }, [controls]);

  const visible = useMemo(() => {
    let list = controls;
    if (filter !== 'all') list = list.filter((c) => c.status === filter);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((c) =>
        `${c.controlCode} ${c.title} ${c.category} ${c.ownerName ?? ''}`.toLowerCase().includes(needle),
      );
    }
    if (sortBy === 'status') {
      return [...list].sort((a, b) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9));
    }
    return [...list].sort((a, b) => String(a.controlCode).localeCompare(String(b.controlCode)));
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
                    {f.implemented}/{f.total} implemented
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
      await exportFrameworkEvidencePack({ orgId, orgName, frameworkId, format: 'pdf' });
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
            <AnimatedNumber value={counts.implemented} /> of {controls.length} controls implemented
          </p>
        </div>
        <div className="flex items-center gap-3">
          <ExpandingActionButton
            icon={<Download size={15} stroke="currentColor" />}
            label="Evidence Pack"
            primary
            disabled={packBusy}
            onClick={exportPack}
          />
          <ComplianceRing
            score={controls.length ? Math.round((counts.implemented / controls.length) * 100) : 0}
            size={56}
            label="score"
          />
        </div>
      </div>

      <TabIndicator<Filter>
        tabs={[
          { id: 'all', label: 'All', badge: counts.all },
          { id: 'implemented', label: 'Implemented', badge: counts.implemented },
          { id: 'in_progress', label: 'In progress', badge: counts.in_progress },
          { id: 'not_started', label: 'Not started', badge: counts.not_started },
          { id: 'needs_review', label: 'Review', badge: counts.needs_review },
          { id: 'non_compliant', label: 'Non-compliant', badge: counts.non_compliant },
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
              { id: 'status', label: 'Status' },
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
            <span>Status</span>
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
                  <Badge label={controlLabel(c.status)} tone={controlTone(c.status)} />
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
    </div>
  );
}
