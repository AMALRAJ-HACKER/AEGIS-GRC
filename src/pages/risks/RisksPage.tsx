import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Plus, AlertTriangle, ChevronRight, ShieldAlert, List, LayoutGrid } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/States';
import { Tabs } from '@/components/ui/Tabs';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchRisks } from '@/services/api';
import { canAddRisk } from '@/lib/permissions';
import { severityLabel, severityFromScore, fmtDate } from '@/lib/format';

type Filter = 'all' | 'open' | 'critical' | 'high' | 'medium' | 'low' | 'closed';
type View = 'list' | 'matrix';
type Cell = { likelihood: number; impact: number };

const severityTone = (s: string) =>
  s === 'critical' ? 'critical' : s === 'high' ? 'warning' : s === 'medium' ? 'info' : 'success';

// Same 1–5 scales used by the risk form (inherent risk heat map).
const LIKELIHOOD_LABELS = ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'];
const IMPACT_LABELS = ['Negligible', 'Minor', 'Moderate', 'Major', 'Catastrophic'];
const LIKELIHOOD_ROWS = [5, 4, 3, 2, 1];
const IMPACT_COLS = [1, 2, 3, 4, 5];

const cellTone = (score: number): string =>
  score >= 17
    ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
    : score >= 10
      ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
      : score >= 5
        ? 'border-blue-200 bg-blue-50 text-blue-dark hover:bg-blue-100'
        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100';

const cellLegend = [
  { label: 'Low', range: '1–4', swatch: 'border-emerald-200 bg-emerald-50' },
  { label: 'Medium', range: '5–9', swatch: 'border-blue-200 bg-blue-50' },
  { label: 'High', range: '10–16', swatch: 'border-amber-200 bg-amber-50' },
  { label: 'Critical', range: '17–25', swatch: 'border-red-200 bg-red-50' },
];

export function RisksPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const role = orgCtx?.role ?? 'staff';
  const navigate = useNavigate();

  const [filter, setFilter] = useState<Filter>('open');
  const [q, setQ] = useState('');
  const [view, setView] = useState<View>('list');
  const [selectedCell, setSelectedCell] = useState<Cell | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['risks', orgId],
    queryFn: () => fetchRisks(orgId),
    enabled: !!orgId,
  });

  const risks = (data ?? []) as any[];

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

    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((r) =>
        `${r.title} ${r.category ?? ''} ${r.owner?.full_name ?? ''}`.toLowerCase().includes(needle),
      );
    }
    return list;
  }, [risks, filter, q]);

  // Inherent likelihood × impact buckets for the matrix view.
  const matrix = useMemo(() => {
    const cells: Record<string, any[]> = {};
    for (const r of visible) {
      const likelihood = Number(r.likelihood);
      const impact = Number(r.impact);
      if (!Number.isInteger(likelihood) || !Number.isInteger(impact) || likelihood < 1 || likelihood > 5 || impact < 1 || impact > 5) {
        continue;
      }
      const key = `${likelihood}-${impact}`;
      (cells[key] ??= []).push(r);
    }
    return cells;
  }, [visible]);

  const plottedCount = useMemo(() => Object.values(matrix).reduce((sum, list) => sum + list.length, 0), [matrix]);
  const selectedRisks = selectedCell ? matrix[`${selectedCell.likelihood}-${selectedCell.impact}`] ?? [] : [];

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-navy">Risk Register</h1>
          <p className="mt-1 text-sm text-slate-500">
            {counts.open} open · {counts.critical} critical · {counts.high} high
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => navigate('/risks/new')}
          disabled={!canAddRisk(role)}
          title={canAddRisk(role) ? 'Add a risk' : 'Your role cannot add risks'}
        >
          <Plus size={15} stroke="currentColor" /> Add risk
        </Button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { key: 'critical', label: 'Critical', value: counts.critical, color: 'bg-crimson' },
          { key: 'high', label: 'High', value: counts.high, color: 'bg-amber2' },
          { key: 'medium', label: 'Medium', value: counts.medium, color: 'bg-blue' },
          { key: 'low', label: 'Low', value: counts.low, color: 'bg-emerald2' },
        ].map((s) => (
          <Card key={s.key} className="flex items-center gap-3 p-4">
            <span className={`h-9 w-1 rounded-full ${s.color}`} />
            <div>
              <p className="text-xl font-bold text-navy">{s.value}</p>
              <p className="text-[11px] font-medium text-slate-500">{s.label}</p>
            </div>
          </Card>
        ))}
      </div>

      <Tabs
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
          setFilter(id as Filter);
          setSelectedCell(null);
        }}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSelectedCell(null);
            }}
            placeholder="Search risks, category or owner…"
            className="w-full rounded-lg border border-line bg-white py-2 pl-9 pr-3 text-sm text-ink placeholder:text-slate-500 focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/15"
          />
        </div>
        <div role="group" className="inline-flex w-fit shrink-0 rounded-lg border border-line bg-white p-0.5" aria-label="Risk view">
          <button
            type="button"
            onClick={() => { setView('list'); setSelectedCell(null); }}
            aria-pressed={view === 'list'}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-ring ${
              view === 'list' ? 'bg-navy text-white' : 'text-slate-600 hover:bg-gray-100'
            }`}
          >
            <List size={14} stroke="currentColor" /> List
          </button>
          <button
            type="button"
            onClick={() => { setView('matrix'); setSelectedCell(null); }}
            aria-pressed={view === 'matrix'}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-ring ${
              view === 'matrix' ? 'bg-navy text-white' : 'text-slate-600 hover:bg-gray-100'
            }`}
          >
            <LayoutGrid size={14} stroke="currentColor" /> Matrix
          </button>
        </div>
      </div>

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
              : 'Try another severity tab or clear the search.'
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
          <CardHeader title="Risk matrix" subtitle="Inherent likelihood (rows) × impact (columns)" />
          <CardBody>
            <div className="thin-scroll overflow-x-auto">
              <div className="grid min-w-[620px] grid-cols-[92px_repeat(5,minmax(88px,1fr))] gap-1.5">
                <div className="self-end pb-2 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  L ↓ / I →
                </div>
                {IMPACT_COLS.map((impact) => (
                  <div key={impact} className="pb-2 text-center">
                    <p className="text-xs font-bold text-navy">{impact}</p>
                    <p className="text-[10px] leading-tight text-slate-500">{IMPACT_LABELS[impact - 1]}</p>
                  </div>
                ))}
                {LIKELIHOOD_ROWS.map((likelihood) => (
                  <Fragment key={likelihood}>
                    <div className="flex flex-col justify-center pr-1 text-right">
                      <p className="text-xs font-bold text-navy">{likelihood}</p>
                      <p className="text-[10px] leading-tight text-slate-500">{LIKELIHOOD_LABELS[likelihood - 1]}</p>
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
                          <span className="text-base font-bold leading-none">{risksInCell.length || '—'}</span>
                          <span className="mt-1 text-[9px] font-semibold uppercase tracking-wide opacity-75">{riskWord}</span>
                        </button>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3">
              <span className="text-[11px] font-semibold text-slate-500">Severity</span>
              {cellLegend.map((l) => (
                <span key={l.label} className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                  <span className={`h-3 w-3 rounded border ${l.swatch}`} />
                  {l.label} <span className="text-slate-500">({l.range})</span>
                </span>
              ))}
              {plottedCount < visible.length && (
                <span className="ml-auto text-[11px] text-slate-500">
                  {plottedCount} of {visible.length} risks have a valid 1–5 score
                </span>
              )}
            </div>

            <div className="mt-4">
              {selectedCell ? (
                <div className="rounded-xl border border-line bg-canvas p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-navy">
                        Likelihood {selectedCell.likelihood} · Impact {selectedCell.impact}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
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
                    <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-white">
                      {selectedRisks.map((r) => (
                        <li key={r.id}>
                          <Link
                            to={`/risks/${r.id}`}
                            className="flex items-center gap-2 px-3 py-2.5 transition-colors hover:bg-slate-50"
                          >
                            <AlertTriangle size={13} className="shrink-0 text-slate-500" />
                            <span className="min-w-0 flex-1 truncate text-xs font-medium text-navy">{r.title}</span>
                            <span className="hidden shrink-0 text-[11px] text-slate-500 sm:block">
                              {r.category ?? 'Uncategorised'}
                            </span>
                            <span className="hidden shrink-0 text-[11px] text-slate-500 md:block">
                              {r.owner?.full_name ?? 'Unassigned'}
                            </span>
                            <ChevronRight size={14} className="shrink-0 text-slate-500" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-xs text-slate-500">No risks in this cell.</p>
                  )}
                </div>
              ) : (
                <p className="text-center text-[11px] text-slate-500">
                  Select a cell to see the risks plotted in it.
                </p>
              )}
            </div>
          </CardBody>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[1fr_130px_100px_90px_150px_130px_36px] gap-3 border-b border-line bg-slate-50 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 lg:grid">
            <span>Risk</span>
            <span>Category</span>
            <span>Severity</span>
            <span>Score</span>
            <span>Owner</span>
            <span>Target</span>
            <span />
          </div>
          <ul className="divide-y divide-line">
            {visible.map((r) => {
              const score = r.residual_score ?? (Number(r.likelihood) || 0) * (Number(r.impact) || 0);
              const sev = r.severity ?? severityFromScore(score);
              return (
                <li key={r.id}>
                  <Link
                    to={`/risks/${r.id}`}
                    className="grid grid-cols-1 items-center gap-2 px-5 py-3.5 transition-colors hover:bg-slate-50 lg:grid-cols-[1fr_130px_100px_90px_150px_130px_36px] lg:gap-3"
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <AlertTriangle
                          size={14}
                          className={
                            sev === 'critical'
                              ? 'shrink-0 text-crimson'
                              : sev === 'high'
                                ? 'shrink-0 text-amber'
                                : 'shrink-0 text-slate-500'
                          }
                        />
                        <span className="truncate text-sm font-medium text-navy">{r.title}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-slate-500 lg:hidden">
                        {r.category ?? 'Uncategorised'} · {severityLabel(sev)} · score {score}
                      </span>
                    </span>
                    <span className="hidden truncate text-xs text-slate-500 lg:block">{r.category ?? '—'}</span>
                    <span className="hidden lg:block">
                      <Badge label={severityLabel(sev)} tone={severityTone(sev) as any} />
                    </span>
                    <span className="hidden text-xs font-semibold text-navy lg:block">{score}</span>
                    <span className="hidden truncate text-xs text-slate-500 lg:block">
                      {r.owner?.full_name ?? 'Unassigned'}
                    </span>
                    <span className="hidden text-xs text-slate-500 lg:block">{fmtDate(r.target_date)}</span>
                    <ChevronRight size={15} className="hidden text-slate-500 lg:block" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
