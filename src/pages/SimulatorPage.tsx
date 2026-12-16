import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SlidersHorizontal, RotateCcw, Save, CheckCircle2, AlertCircle } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/States';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { PressableButton } from '@/components/motion/PressableButton';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchTwinSnapshot, saveScenario, simulateTwin, type TwinAssumptions } from '@/services/simulator';

const EMPTY: TwinAssumptions = {
  failedAssessmentIds: [],
  expiredEvidenceIds: [],
  adoptFrameworkId: null,
  newCriticalFindings: 0,
};

export function SimulatorPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const qc = useQueryClient();

  const [assumptions, setAssumptions] = useState<TwinAssumptions>(EMPTY);
  const [scenarioName, setScenarioName] = useState('Board scenario');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: snapshot, isLoading, isError, refetch } = useQuery({
    enabled: !!orgId,
    queryKey: ['twinSnapshot', orgId],
    queryFn: () => fetchTwinSnapshot(orgId),
  });

  const result = useMemo(
    () => (snapshot ? simulateTwin(snapshot, assumptions) : null),
    [snapshot, assumptions],
  );

  const toggle = (key: 'failedAssessmentIds' | 'expiredEvidenceIds', id: string) => {
    setNotice(null);
    setAssumptions((prev) => {
      const next = new Set(prev[key]);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { ...prev, [key]: Array.from(next) };
    });
  };

  const reset = () => {
    setAssumptions(EMPTY);
    setNotice(null);
    setError(null);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId || !userId || !result) return;
    if (!scenarioName.trim()) {
      setError('Give the scenario a short name.');
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await saveScenario(orgId, userId, scenarioName.trim(), assumptions, result);
      qc.invalidateQueries({ queryKey: ['twinSnapshot', orgId] });
      setNotice(`Saved scenario “${scenarioName.trim()}” to workspace.`);
    } catch (err: any) {
      setError(err?.message ?? 'Could not save scenario.');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !snapshot || !result) {
    return (
      <div className="w-full space-y-5" aria-busy="true">
        <div className="space-y-2 border-b border-line pb-5">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <Card>
        <CardBody className="py-12 text-center">
          <p className="text-sm font-semibold text-navy">Could not load workspace twin snapshot</p>
          <Button className="mt-4" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </CardBody>
      </Card>
    );
  }

  const implementedControls = snapshot.controls.filter((c) => c.status === 'implemented').slice(0, 14);
  const evidenceOptions = snapshot.evidence.slice(0, 12);
  const inactiveFrameworks = snapshot.frameworks.filter((f) => !f.activated && f.controlCount > 0).slice(0, 10);
  const activeCount =
    assumptions.failedAssessmentIds.length +
    assumptions.expiredEvidenceIds.length +
    (assumptions.adoptFrameworkId ? 1 : 0) +
    assumptions.newCriticalFindings;

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            Compliance Digital Twin
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
            Simulate a control failure, expired evidence, a new framework, or critical findings before they happen. Scoring is deterministic; the narrative reflects the exact delta.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={reset} disabled={activeCount === 0}>
          <RotateCcw size={14} /> Reset scenario
        </Button>
      </div>

      {/* Baseline vs Simulated Strip */}
      <div className="grid grid-cols-1 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-5">
          <p className="text-xs font-medium text-ink-muted">Compliance score</p>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="font-display text-3xl font-normal text-navy tabular-nums">
              <AnimatedNumber value={result.after.complianceScore} suffix="%" />
            </span>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              baseline {result.before.complianceScore}%
            </span>
          </div>
          {result.deltas.complianceScore !== 0 && (
            <p className={`mt-1 font-mono text-xs font-semibold tabular-nums ${result.deltas.complianceScore < 0 ? 'text-crimson' : 'text-emerald'}`}>
              {result.deltas.complianceScore > 0 ? '+' : ''}{result.deltas.complianceScore} pts
            </p>
          )}
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-ink-muted">Audit readiness</p>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="font-display text-3xl font-normal text-accent tabular-nums">
              <AnimatedNumber value={result.after.auditReadiness} suffix="%" />
            </span>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              baseline {result.before.auditReadiness}%
            </span>
          </div>
          {result.deltas.auditReadiness !== 0 && (
            <p className={`mt-1 font-mono text-xs font-semibold tabular-nums ${result.deltas.auditReadiness < 0 ? 'text-crimson' : 'text-emerald'}`}>
              {result.deltas.auditReadiness > 0 ? '+' : ''}{result.deltas.auditReadiness} pts
            </p>
          )}
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-ink-muted">Risk exposure</p>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className={`font-display text-3xl font-normal tabular-nums ${result.deltas.riskExposure > 0 ? 'text-crimson' : 'text-navy'}`}>
              <AnimatedNumber value={result.after.riskExposure} />
            </span>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              baseline {result.before.riskExposure}
            </span>
          </div>
          {result.deltas.riskExposure !== 0 && (
            <p className={`mt-1 font-mono text-xs font-semibold tabular-nums ${result.deltas.riskExposure > 0 ? 'text-crimson' : 'text-emerald'}`}>
              {result.deltas.riskExposure > 0 ? '+' : ''}{result.deltas.riskExposure} pts
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Interactive What-If Controls */}
        <Card className="xl:col-span-7">
          <CardHeader
            title="Scenario assumptions"
            subtitle="Toggle what-if conditions to model blast radius immediately"
            action={<Badge label={`${activeCount} active`} tone={activeCount > 0 ? 'warning' : 'default'} />}
          />
          <CardBody className="space-y-5">
            <div>
              <p className="mb-2 text-xs font-semibold text-navy">Controls that fail</p>
              {implementedControls.length ? (
                <div className="flex flex-wrap gap-2">
                  {implementedControls.map((control) => {
                    const on = assumptions.failedAssessmentIds.includes(control.assessmentId);
                    return (
                      <PressableButton
                        key={control.assessmentId}
                        type="button"
                        onClick={() => toggle('failedAssessmentIds', control.assessmentId)}
                        className={`rounded-control border px-3 py-1.5 text-xs font-semibold transition-colors focus-ring ${
                          on
                            ? 'border-crimson bg-crimson-light text-crimson'
                            : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-navy'
                        }`}
                      >
                        <span className="font-mono">{control.controlCode}</span>
                        <span className="max-w-[180px] truncate">{control.title}</span>
                      </PressableButton>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">No implemented controls yet. Mark controls implemented first.</p>
              )}
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-navy">Evidence that expires</p>
              {evidenceOptions.length ? (
                <div className="flex flex-wrap gap-2">
                  {evidenceOptions.map((item) => {
                    const on = assumptions.expiredEvidenceIds.includes(item.id);
                    return (
                      <PressableButton
                        key={item.id}
                        type="button"
                        onClick={() => toggle('expiredEvidenceIds', item.id)}
                        className={`rounded-control border px-3 py-1.5 text-xs font-semibold transition-colors focus-ring ${
                          on
                            ? 'border-amber bg-amber-light text-amber'
                            : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-navy'
                        }`}
                      >
                        <span className="max-w-[200px] truncate">{item.title}</span>
                      </PressableButton>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">No evidence items in the workspace yet.</p>
              )}
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-navy">Adopt an additional framework</p>
              {inactiveFrameworks.length ? (
                <div className="flex flex-wrap gap-2">
                  {inactiveFrameworks.map((fw) => {
                    const on = assumptions.adoptFrameworkId === fw.id;
                    return (
                      <PressableButton
                        key={fw.id}
                        type="button"
                        onClick={() =>
                          setAssumptions((prev) => ({
                            ...prev,
                            adoptFrameworkId: on ? null : fw.id,
                          }))
                        }
                        className={`rounded-control border px-3 py-1.5 text-xs font-semibold transition-colors focus-ring ${
                          on
                            ? 'border-accent bg-accent text-white'
                            : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-navy'
                        }`}
                      >
                        {fw.name} ({fw.controlCount})
                      </PressableButton>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">Every catalog framework is already activated.</p>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-line pt-4">
              <div>
                <p className="text-xs font-semibold text-navy">Hypothetical new critical findings</p>
                <p className="text-xs text-ink-muted">Each adds +20 inherent risk score to open exposure</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={assumptions.newCriticalFindings === 0}
                  onClick={() =>
                    setAssumptions((prev) => ({
                      ...prev,
                      newCriticalFindings: Math.max(0, prev.newCriticalFindings - 1),
                    }))
                  }
                >
                  −
                </Button>
                <span className="w-8 text-center font-mono text-sm font-semibold text-navy tabular-nums">
                  <AnimatedNumber value={assumptions.newCriticalFindings} />
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setAssumptions((prev) => ({
                      ...prev,
                      newCriticalFindings: prev.newCriticalFindings + 1,
                    }))
                  }
                >
                  +
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>

        {/* Outcome, Blast Radius & Save */}
        <div className="space-y-5 xl:col-span-5">
          <Card>
            <CardHeader
              title="Simulated outcome & narrative"
              subtitle="Deterministic impact summary"
              action={<SlidersHorizontal size={16} className="text-ink-muted" />}
            />
            <CardBody className="space-y-4">
              <ul className="space-y-2 text-xs leading-relaxed text-ink-secondary">
                {result.narrative.map((line, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>

              <div className="space-y-2 border-t border-line pt-3">
                <p className="text-xs font-semibold text-navy">Blast radius</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-control bg-surface-subtle/55 px-3 py-2">
                    <span className="text-ink-muted">Frameworks affected</span>
                    <p className="mt-0.5 font-medium text-navy">
                      {result.blastRadius.frameworks.length ? result.blastRadius.frameworks.join(', ') : 'None'}
                    </p>
                  </div>
                  <div className="rounded-control bg-surface-subtle/55 px-3 py-2">
                    <span className="text-ink-muted">Controls impacted</span>
                    <p className="mt-0.5 font-mono font-medium text-navy tabular-nums">
                      {result.blastRadius.controls.length} failed
                      {result.blastRadius.addedControls ? ` · +${result.blastRadius.addedControls} added` : ''}
                    </p>
                  </div>
                </div>
                {result.blastRadius.controls.length > 0 && (
                  <ul className="space-y-1 text-xs text-ink-secondary">
                    {result.blastRadius.controls.slice(0, 6).map((c, idx) => (
                      <li key={idx} className="truncate font-mono text-[11px]">• {c}</li>
                    ))}
                  </ul>
                )}
                {result.blastRadius.evidence.length > 0 && (
                  <p className="text-xs text-ink-muted">
                    Evidence removed: {result.blastRadius.evidence.slice(0, 4).join(', ')}
                    {result.blastRadius.evidence.length > 4 ? '…' : ''}
                  </p>
                )}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Save scenario" subtitle="Store assumptions and simulated deltas to workspace" />
            <CardBody>
              <form onSubmit={save} className="space-y-3">
                <Input
                  label="Scenario name"
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder="e.g. Q1 Board Risk Scenario"
                />
                {error && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-crimson">
                    <AlertCircle size={14} /> {error}
                  </p>
                )}
                {notice && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-emerald">
                    <CheckCircle2 size={14} /> {notice}
                  </p>
                )}
                <Button type="submit" loading={saving} className="w-full">
                  <Save size={14} /> Save scenario
                </Button>
              </form>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
