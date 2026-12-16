import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Plus,
  AlertTriangle,
  ChevronRight,
  ShieldAlert,
  List,
  LayoutGrid,
  Download,
  SlidersHorizontal,
  Archive,
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { SortableList } from '@/components/motion/SortableList';
import { ExpandableCard } from '@/components/motion/ExpandableCard';
import { ExpandingActionButton } from '@/components/motion/ExpandingActionButton';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { MorphIcon } from '@/components/motion/MorphIcon';
import { UndoToast } from '@/components/motion/UndoToast';
import { useUndoableAction } from '@/components/motion/useUndoableAction';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchRisks, archiveRisk } from '@/services/api';
import { canAddRisk } from '@/lib/permissions';
import { severityLabel, severityFromScore, fmtDate, downloadCsv, logActivity } from '@/lib/format';

type Filter = 'all' | 'open' | 'critical' | 'high' | 'medium' | 'low' | 'closed';
type View = 'list' | 'matrix';
type SortBy = 'score' | 'recent' | 'due';
type Cell = { likelihood: number; impact: number };

const severityTone = (s: string) =>
  s === 'critical' ? 'critical' : s === 'high' ? 'warning' : s === 'medium' ? 'info' : 'success';

const LIKELIHOOD_LABELS = ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'];
const IMPACT_LABELS = ['Negligible', 'Minor', 'Moderate', 'Major', 'Catastrophic'];
const LIKELIHOOD_ROWS = [5, 4, 3, 2, 1];
const IMPACT_COLS = [1, 2, 3, 4, 5];

const cellTone = (score: number): string =>
  score >= 17
    ? 'border-crimson/30 bg-crimson-light text-crimson hover:bg-crimson/15'
    : score >= 10
      ? 'border-amber/30 bg-amber-light text-amber-dark hover:bg-amber/15'
      : score >= 5
        ? 'border-accent/30 bg-accent-light text-accent-dark hover:bg-accent/15'
        : 'border-emerald/30 bg-emerald-light text-emerald-dark hover:bg-emerald/15';

const cellLegend = [
  { label: 'Low', range: '1–4', swatch: 'border-emerald/30 bg-emerald-light' },
  { label: 'Medium', range: '5–9', swatch: 'border-accent/30 bg-accent-light' },
  { label: 'High', range: '10–16', swatch: 'border-amber/30 bg-amber-light' },
  { label: 'Critical', range: '17–25', swatch: 'border-crimson/30 bg-crimson-light' },
];

export function RisksPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const role = orgCtx?.role ?? 'staff';
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<Filter>('open');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortBy>('score');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [q, setQ] = useState('');
  const [view, setView] = useState<View>('list');
  const [selectedCell, setSelectedCell] = useState<Cell | null>(null);
  const [pendingArchivedIds, setPendingArchivedIds] = useState<Set<string>>(new Set());

  const { activeToast, scheduleAction, undo } = useUndoableAction<any>();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['risks', orgId],
    queryFn: () => fetchRisks(orgId),
    enabled: !!orgId,
  });

  const risks = useMemo(
    () => ((data ?? []) as any[]).filter((r) => !pendingArchivedIds.has(r.id)),
    [data, pendingArchivedIds],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    risks.forEach((r) => {
      if (r.category) set.add(r.category);
    });
    return ['all', ...Array.from(set).sort()];
  }, [risks]);

  const counts = useMemo(() => {
    const open = risks.filter((r) => r.status !== 'closed');
    return {
      all: risks.length,
      open: open.length,
      critical: open.filter((r) => r.severity === 'critical').length,
      high: open.filter((r) => r.severity === 'high').length,
      medium: open.filter((r) => r.severity === 'medium').length,
      low: open.filter((r) => r.severity === 'low').length,
      closed: risks.filter((r) => r.status === 'closed').length,
    };
  }, [risks]);

  const visible = useMemo(() => {
    let list = risks;
    if (filter === 'open') list = list.filter((r) => r.status !== 'closed');
    else if (filter === 'closed') list = list.filter((r) => r.status === 'closed');
    else if (filter !== 'all') list = list.filter((r) => r.status !== 'closed' && r.severity === filter);

    if (categoryFilter !== 'all') {
      list = list.filter((r) => r.category === categoryFilter);
    }

    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((r) =>
        `${r.title} ${r.category ?? ''} ${r.owner?.full_name ?? ''} ${r.mitigation_plan ?? ''}`
          .toLowerCase()
          .includes(needle),
      );
    }

    return [...list].sort((a, b) => {
      if (sortBy === 'score') {
        const sa = a.residual_score ?? (Number(a.likelihood) || 0) * (Number(a.impact) || 0);
        const sb = b.residual_score ?? (Number(b.likelihood) || 0) * (Number(b.impact) || 0);
        return sb - sa;
      }
      if (sortBy === 'due') {
        const da = a.target_date ? new Date(a.target_date).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.target_date ? new Date(b.target_date).getTime() : Number.MAX_SAFE_INTEGER;
        return da - db;
      }
      return new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime();
    });
  }, [risks, filter, categoryFilter, q, sortBy]);

  const matrix = useMemo(() => {
    const cells: Record<string, any[]> = {};
    for (const r of visible) {
      const likelihood = Number(r.likelihood);
      const impact = Number(r.impact);
      if (
        !Number.isInteger(likelihood) ||
        !Number.isInteger(impact) ||
        likelihood < 1 ||
        likelihood > 5 ||
        impact < 1 ||
        impact > 5
      ) {
        continue;
      }
      const key = `${likelihood}-${impact}`;
      (cells[key] ??= []).push(r);
    }
    return cells;
  }, [visible]);

  const plottedCount = useMemo(
    () => Object.values(matrix).reduce((sum, list) => sum + list.length, 0),
    [matrix],
  );
  const selectedRisks = selectedCell
    ? matrix[`${selectedCell.likelihood}-${selectedCell.impact}`] ?? []
    : [];

  const handleArchive = (r: any, index: number) => {
    setPendingArchivedIds((prev) => new Set(prev).add(r.id));
    scheduleAction({
      id: r.id,
      item: r,
      index,
      label: `Archived "${r.title}"`,
      windowMs: 6000,
      onCommit: async (riskItem) => {
        await archiveRisk(riskItem.id, true);
        await logActivity(orgId, 'risk_archived', 'risk', riskItem.id, { title: riskItem.title });
        queryClient.invalidateQueries({ queryKey: ['risks', orgId] });
      },
    });
  };

  const handleUndo = () => {
    const restored = undo();
    if (!restored) return;
    setPendingArchivedIds((prev) => {
      const next = new Set(prev);
      next.delete(restored.id);
      return next;
    });
  };

  const exportCsv = () => {
    downloadCsv(
      'aegis-risk-register.csv',
      visible.map((r) => ({
        title: r.title,
        category: r.category ?? '',
        severity: r.severity,
        likelihood: r.likelihood,
        impact: r.impact,
        score: r.residual_score ?? (Number(r.likelihood) || 0) * (Number(r.impact) || 0),
        status: r.status,
        owner: r.owner?.full_name ?? '',
        target_date: r.target_date ?? '',
      })),
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading risk register">
        <div className="flex items-end justify-between border-b border-line pb-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-4 w-64" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-28" />
          </div>
        </div>
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            Risk Register
          </h1>
          <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
            {counts.open} open · {counts.critical} critical · {counts.high} high
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ExpandingActionButton
            icon={<Download size={15} stroke="currentColor" />}
            label="Export CSV"
            onClick={exportCsv}
          />
          <ExpandingActionButton
            icon={<Plus size={15} stroke="currentColor" />}
            label="Add risk"
            primary
            disabled={!canAddRisk(role)}
            onClick={() => navigate('/risks/new')}
          />
        </div>
      </div>

      {/* Architectural hairline summary strip */}
      <div className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
        {[
          { key: 'critical', label: 'Critical', value: counts.critical, tone: 'text-crimson' },
          { key: 'high', label: 'High', value: counts.high, tone: 'text-amber-dark' },
          { key: 'medium', label: 'Medium', value: counts.medium, tone: 'text-accent' },
          { key: 'low', label: 'Low', value: counts.low, tone: 'text-emerald' },
        ].map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => {
              setFilter(s.key as Filter);
              setSelectedCell(null);
            }}
            className="px-5 py-3.5 text-left transition-colors hover:bg-surface-subtle/40 focus-ring"
          >
            <p className="text-xs font-medium text-ink-secondary">{s.label}</p>
            <p className={`mt-1 font-display text-2xl font-normal tabular-nums ${s.tone}`}>
              <AnimatedNumber value={s.value} />
            </p>
          </button>
        ))}
      </div>

      <TabIndicator<Filter>
        tabs={[
          { id: 'open', label: 'Open', badge: counts.open },
          { id: 'critical', label: 'Critical', badge: counts.critical },
          { id: 'high', label: 'High', badge: counts.high },
          { id: 'medium', label: 'Medium', badge: counts.medium },
          { id: 'low', label: 'Low', badge: counts.low },
          { id: 'closed', label: 'Closed', badge: counts.closed },
          { id: 'all', label: 'All', badge: counts.all },
        ]}
        active={filter}
        onChange={(id) => {
          setFilter(id);
          setSelectedCell(null);
        }}
        ariaLabel="Filter risks by severity"
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full max-w-sm">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setSelectedCell(null);
              }}
              placeholder="Search risks, category, or owner…"
              className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-ring"
            />
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
          >
            <SlidersHorizontal size={14} stroke="currentColor" />
            Sort &amp; Filter
            <MorphIcon pair="chevron" active={filtersOpen} size={13} />
          </Button>
        </div>

        <TabIndicator<View>
          tabs={[
            { id: 'list', label: 'List', icon: <List size={14} stroke="currentColor" /> },
            { id: 'matrix', label: '5×5 Matrix', icon: <LayoutGrid size={14} stroke="currentColor" /> },
          ]}
          active={view}
          onChange={(v) => {
            setView(v);
            setSelectedCell(null);
          }}
          variant="pill"
          ariaLabel="Risk view mode"
        />
      </div>

      {filtersOpen && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Sort rows by</div>
              <TabIndicator<SortBy>
                tabs={[
                  { id: 'score', label: 'Highest Score' },
                  { id: 'recent', label: 'Newest' },
                  { id: 'due', label: 'Target Date' },
                ]}
                active={sortBy}
                onChange={setSortBy}
                variant="pill"
                ariaLabel="Sort risks"
              />
            </div>

            {categories.length > 1 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="risk-category-filter"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
                >
                  Category
                </label>
                <select
                  id="risk-category-filter"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-navy focus-ring"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'all' ? 'All categories' : cat}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </Card>
      )}

      {isError ? (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="text-sm font-semibold text-navy">Could not load risks</p>
            <Button className="mt-4" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </CardBody>
        </Card>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<ShieldAlert size={22} stroke="currentColor" />}
          title={counts.all === 0 ? 'No risks in the register yet' : 'No risks match this view'}
          message={
            counts.all === 0
              ? 'Add your first risk to start tracking likelihood, impact and mitigation.'
              : 'Try another severity tab, category filter, or search term.'
          }
          action={
            counts.all === 0 && canAddRisk(role) ? (
              <Button size="sm" onClick={() => navigate('/risks/new')}>
                Add risk
              </Button>
            ) : undefined
          }
        />
      ) : view === 'matrix' ? (
        <Card>
          <CardHeader title="5×5 Risk Matrix" subtitle="Inherent likelihood (rows) × impact (columns)" />
          <CardBody>
            <div className="thin-scroll overflow-x-auto">
              <div className="grid min-w-[620px] grid-cols-[92px_repeat(5,minmax(88px,1fr))] gap-1.5">
                <div className="self-end pb-2 text-center text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                  L ↓ / I →
                </div>
                {IMPACT_COLS.map((impact) => (
                  <div key={impact} className="pb-2 text-center">
                    <p className="font-mono text-xs font-bold text-navy">{impact}</p>
                    <p className="text-[10px] leading-tight text-ink-muted">{IMPACT_LABELS[impact - 1]}</p>
                  </div>
                ))}
                {LIKELIHOOD_ROWS.map((likelihood) => (
                  <Fragment key={likelihood}>
                    <div className="flex flex-col justify-center pr-1 text-right">
                      <p className="font-mono text-xs font-bold text-navy">{likelihood}</p>
                      <p className="text-[10px] leading-tight text-ink-muted">{LIKELIHOOD_LABELS[likelihood - 1]}</p>
                    </div>
                    {IMPACT_COLS.map((impact) => {
                      const score = likelihood * impact;
                      const risksInCell = matrix[`${likelihood}-${impact}`] ?? [];
                      const riskWord = risksInCell.length === 1 ? 'risk' : 'risks';
                      const selected = selectedCell?.likelihood === likelihood && selectedCell?.impact === impact;
                      return (
                        <button
                          key={impact}
                          type="button"
                          disabled={risksInCell.length === 0}
                          onClick={() => setSelectedCell({ likelihood, impact })}
                          aria-pressed={selected}
                          aria-label={`Likelihood ${likelihood}, impact ${impact}, score ${score}, ${risksInCell.length} ${riskWord}`}
                          title={`Likelihood ${likelihood} × impact ${impact} · Score ${score} · ${risksInCell.length} ${riskWord}`}
                          className={`flex h-16 flex-col items-center justify-center rounded-lg border text-center transition-colors focus-ring ${cellTone(score)} ${
                            selected ? 'ring-2 ring-navy/50' : ''
                          } ${risksInCell.length === 0 ? 'cursor-default opacity-60' : ''}`}
                        >
                          <span className="font-mono text-base font-bold leading-none tabular-nums">
                            {risksInCell.length || '—'}
                          </span>
                          <span className="mt-1 text-[9px] font-semibold uppercase tracking-wide opacity-75">
                            {riskWord}
                          </span>
                        </button>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3">
              <span className="text-[11px] font-semibold text-ink-muted">Severity</span>
              {cellLegend.map((l) => (
                <span key={l.label} className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary">
                  <span className={`h-3 w-3 rounded border ${l.swatch}`} />
                  {l.label} <span className="font-mono text-ink-muted">({l.range})</span>
                </span>
              ))}
              {plottedCount < visible.length && (
                <span className="ml-auto text-[11px] text-ink-muted">
                  {plottedCount} of {visible.length} risks have a valid 1–5 score
                </span>
              )}
            </div>

            <div className="mt-4">
              {selectedCell ? (
                <div className="rounded-card border border-line bg-canvas p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-navy">
                        Likelihood {selectedCell.likelihood} · Impact {selectedCell.impact}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                        Score {selectedCell.likelihood * selectedCell.impact} · {selectedRisks.length}{' '}
                        {selectedRisks.length === 1 ? 'risk' : 'risks'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        label={severityLabel(severityFromScore(selectedCell.likelihood * selectedCell.impact))}
                        tone={severityTone(severityFromScore(selectedCell.likelihood * selectedCell.impact)) as any}
                      />
                      <Button variant="ghost" size="sm" onClick={() => setSelectedCell(null)}>
                        Clear
                      </Button>
                    </div>
                  </div>
                  {selectedRisks.length > 0 ? (
                    <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
                      {selectedRisks.map((r) => (
                        <li key={r.id}>
                          <Link
                            to={`/risks/${r.id}`}
                            className="flex items-center gap-2 px-3 py-2.5 transition-colors hover:bg-surface-subtle/40"
                          >
                            <AlertTriangle size={13} className="shrink-0 text-ink-muted" />
                            <span className="min-w-0 flex-1 truncate text-xs font-medium text-navy">{r.title}</span>
                            <span className="hidden shrink-0 text-[11px] text-ink-muted sm:block">
                              {r.category ?? 'Uncategorised'}
                            </span>
                            <span className="hidden shrink-0 text-[11px] text-ink-muted md:block">
                              {r.owner?.full_name ?? 'Unassigned'}
                            </span>
                            <ChevronRight size={14} className="shrink-0 text-ink-muted" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-xs text-ink-muted">No risks in this cell.</p>
                  )}
                </div>
              ) : (
                <p className="text-center text-xs text-ink-muted">
                  Select a matrix cell to inspect the risks plotted in it.
                </p>
              )}
            </div>
          </CardBody>
        </Card>
      ) : (
        <SortableList
          items={visible}
          keyExtractor={(r) => r.id}
          className="space-y-2.5"
          renderItem={(r, index) => {
            const inherent = (Number(r.likelihood) || 0) * (Number(r.impact) || 0);
            const score = r.residual_score ?? inherent;
            const sev = r.severity ?? severityFromScore(score);
            return (
              <ExpandableCard
                accessibilityLabel={`Inspect risk ${r.title}`}
                header={
                  <div className="grid grid-cols-1 items-center gap-2 lg:grid-cols-[1fr_130px_100px_80px_140px_110px]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <AlertTriangle
                          size={14}
                          className={
                            sev === 'critical'
                              ? 'shrink-0 text-crimson'
                              : sev === 'high'
                                ? 'shrink-0 text-amber'
                                : 'shrink-0 text-ink-muted'
                          }
                        />
                        <span className="truncate text-sm font-semibold text-navy">{r.title}</span>
                      </div>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted lg:hidden">
                        {r.category ?? 'Uncategorised'} · {severityLabel(sev)} · score {score}
                      </span>
                    </div>
                    <span className="hidden truncate text-xs text-ink-secondary lg:block">
                      {r.category ?? '—'}
                    </span>
                    <span className="hidden lg:block">
                      <Badge label={severityLabel(sev)} tone={severityTone(sev) as any} />
                    </span>
                    <span className="hidden font-mono text-xs font-semibold text-navy tabular-nums lg:block">
                      {score}
                    </span>
                    <span className="hidden truncate text-xs text-ink-muted lg:block">
                      {r.owner?.full_name ?? 'Unassigned'}
                    </span>
                    <span className="hidden font-mono text-xs text-ink-muted tabular-nums lg:block">
                      {r.target_date ? fmtDate(r.target_date) : '—'}
                    </span>
                  </div>
                }
              >
                <div className="space-y-3">
                  {r.description && (
                    <p className="text-xs leading-relaxed text-ink-secondary">{r.description}</p>
                  )}
                  <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                    <div>
                      <div className="font-semibold text-ink-muted">Inherent vs. Residual</div>
                      <div className="mt-0.5 font-mono text-navy tabular-nums">
                        {r.likelihood}×{r.impact} = {inherent}
                        {r.residual_score != null ? ` → residual ${r.residual_score}` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="font-semibold text-ink-muted">Existing Safeguards</div>
                      <div className="mt-0.5 text-ink-secondary">
                        {r.existing_safeguards || 'None documented'}
                      </div>
                    </div>
                    <div>
                      <div className="font-semibold text-ink-muted">Mitigation Plan</div>
                      <div className="mt-0.5 text-ink-secondary">
                        {r.mitigation_plan || 'No mitigation plan recorded'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
                    {canAddRisk(role) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleArchive(r, index)}
                      >
                        <Archive size={13} stroke="currentColor" />
                        Archive
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => navigate(`/risks/${r.id}`)}
                    >
                      Open Risk Detail <ChevronRight size={13} />
                    </Button>
                  </div>
                </div>
              </ExpandableCard>
            );
          }}
        />
      )}

      <UndoToast entry={activeToast} onUndo={handleUndo} />
    </div>
  );
}
