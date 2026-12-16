import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Download, ScrollText, FileCheck2, AlertTriangle } from 'lucide-react';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchFrameworkStats, fetchTasks, fetchRisks, fetchEvidence, updateOrg } from '@/services/api';
import { exportFrameworkEvidencePack } from '@/services/evidencePackExport';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';
import { ComplianceRing, StackedBar } from '@/components/ui/Charts';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { ExpandingActionButton } from '@/components/motion/ExpandingActionButton';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { downloadCsv } from '@/lib/format';
import { AuditReportCard } from '@/components/reports/AuditReportCard';

type ReportType = 'Compliance Health' | 'Control Status Summary' | 'Evidence Coverage' | 'Risk Summary' | 'Task Progress';

const REPORT_TABS: Array<{ id: ReportType; label: string }> = [
  { id: 'Compliance Health', label: 'Compliance Health' },
  { id: 'Control Status Summary', label: 'Control Status' },
  { id: 'Evidence Coverage', label: 'Evidence Coverage' },
  { id: 'Risk Summary', label: 'Risk Summary' },
  { id: 'Task Progress', label: 'Task Progress' },
];

export function ReportsPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const queryClient = useQueryClient();
  const [type, setType] = useState<ReportType>('Compliance Health');
  const [packFrameworkId, setPackFrameworkId] = useState<string>('');
  const [packBusy, setPackBusy] = useState<'pdf' | 'csv' | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const [schedBusy, setSchedBusy] = useState(false);
  const [schedNote, setSchedNote] = useState<string | null>(null);
  const navigate = useNavigate();
  const enabled = !!orgId;

  const stats = useQuery({ queryKey: ['frameworkStats', orgId], queryFn: () => fetchFrameworkStats(orgId), enabled });
  const tasks = useQuery({ queryKey: ['tasks', orgId], queryFn: () => fetchTasks(orgId), enabled });
  const risks = useQuery({ queryKey: ['risks', orgId], queryFn: () => fetchRisks(orgId), enabled });
  const evidence = useQuery({ queryKey: ['evidence', orgId], queryFn: () => fetchEvidence(orgId), enabled });

  const allLoading = stats.isLoading || tasks.isLoading || risks.isLoading || evidence.isLoading;

  const activatedFrameworks = useMemo(
    () => (stats.data ?? []).filter((f: any) => f.activated),
    [stats.data],
  );
  const selectedPackFramework =
    activatedFrameworks.find((f: any) => f.id === packFrameworkId) ?? activatedFrameworks[0] ?? null;

  const controlCounts = useMemo(() => {
    const list = stats.data ?? [];
    return list.reduce(
      (acc, f) => ({
        total: acc.total + f.total,
        implemented: acc.implemented + f.implemented,
        inProgress: acc.inProgress + f.inProgress,
        needsReview: acc.needsReview + f.needsReview,
        nonCompliant: acc.nonCompliant + f.nonCompliant,
        notStarted: acc.notStarted + f.notStarted,
      }),
      { total: 0, implemented: 0, inProgress: 0, notStarted: 0, needsReview: 0, nonCompliant: 0 },
    );
  }, [stats.data]);

  const openRisks = useMemo(() => (risks.data ?? []).filter((x: any) => x.status !== 'closed'), [risks.data]);

  const evidenceCoverage = useMemo(() => {
    const ev = evidence.data ?? [];
    const byCtl = new Set(ev.flatMap((e: any) => e.links?.map((l: any) => l.control_assessment_id) ?? []));
    return {
      total: controlCounts.total,
      withEvidence: byCtl.size,
      withoutEvidence: Math.max(0, controlCounts.total - byCtl.size),
    };
  }, [evidence.data, controlCounts.total]);

  if (allLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading reports">
        <div className="flex items-end justify-between border-b border-line pb-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-52" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-28" />
          </div>
        </div>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  const exportCsv = () => {
    if (type === 'Control Status Summary') {
      downloadCsv(
        'aegis-control-status.csv',
        (stats.data ?? []).map((f) => ({
          framework: f.name,
          version: f.version,
          total: f.total,
          applicable: f.applicable,
          verified: f.verified,
          needsEvidence: f.needsEvidence,
          notApplicable: f.notApplicable,
          implemented: f.implemented,
          inProgress: f.inProgress,
          needsReview: f.needsReview,
          nonCompliant: f.nonCompliant,
          notStarted: f.notStarted,
          score: f.score,
        })),
      );
    } else if (type === 'Evidence Coverage') {
      downloadCsv('aegis-evidence-coverage.csv', [
        {
          total_controls: evidenceCoverage.total,
          controls_with_evidence: evidenceCoverage.withEvidence,
          controls_without_evidence: evidenceCoverage.withoutEvidence,
        },
      ]);
    } else if (type === 'Risk Summary') {
      const r = risks.data ?? [];
      const open = r.filter((x: any) => x.status !== 'closed');
      downloadCsv('aegis-risk-summary.csv', [
        {
          total_risks: r.length,
          open_risks: open.length,
          critical: open.filter((x: any) => x.severity === 'critical').length,
          high: open.filter((x: any) => x.severity === 'high').length,
          medium: open.filter((x: any) => x.severity === 'medium').length,
          low: open.filter((x: any) => x.severity === 'low').length,
        },
      ]);
    } else if (type === 'Task Progress') {
      const t = tasks.data ?? [];
      downloadCsv('aegis-task-progress.csv', [
        {
          total: t.length,
          todo: t.filter((x: any) => x.status === 'todo').length,
          in_progress: t.filter((x: any) => x.status === 'in_progress').length,
          pending_review: t.filter((x: any) => x.status === 'pending_review').length,
          approved: t.filter((x: any) => x.status === 'approved').length,
          done: t.filter((x: any) => x.status === 'done').length,
          blocked: t.filter((x: any) => x.status === 'blocked').length,
        },
      ]);
    } else {
      downloadCsv(
        'aegis-compliance-health.csv',
        (stats.data ?? []).map((f) => ({
          framework: f.name,
          activated: f.activated,
          score: f.score,
          total: f.total,
          applicable: f.applicable,
          verified: f.verified,
          needsEvidence: f.needsEvidence,
        })),
      );
    }
  };

  const handleEvidencePack = async (format: 'pdf' | 'csv') => {
    if (!orgId || !selectedPackFramework) return;
    setPackError(null);
    setPackBusy(format);
    try {
      await exportFrameworkEvidencePack({
        orgId,
        orgName: orgCtx?.org?.name ?? 'Workspace',
        frameworkId: selectedPackFramework.id,
        format,
      });
      await queryClient.invalidateQueries({ queryKey: ['activity'] });
    } catch (e: any) {
      setPackError(e?.message || 'Could not export evidence pack.');
    } finally {
      setPackBusy(null);
    }
  };

  const schedule = (orgCtx?.org?.report_schedule?.frequency ?? 'off') as 'off' | 'weekly' | 'monthly';

  const handleSchedule = async (frequency: 'off' | 'weekly' | 'monthly') => {
    if (!orgId || schedBusy) return;
    setSchedBusy(true);
    setSchedNote(null);
    try {
      await updateOrg(orgId, { report_schedule: { frequency } });
      await queryClient.invalidateQueries({ queryKey: ['currentOrg'] });
      setSchedNote(
        frequency === 'off' ? 'Scheduled reports disabled.' : `Report summary scheduled ${frequency}.`,
      );
    } catch (e: any) {
      setSchedNote(e?.message || 'Unable to save schedule.');
    } finally {
      setSchedBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            Reports &amp; Audit
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Audit-ready posture summaries, evidence packs, and compliance exports from live workspace data.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ExpandingActionButton
            icon={<ScrollText size={15} stroke="currentColor" />}
            label="Audit Log"
            onClick={() => navigate('/audit-log')}
          />
          <ExpandingActionButton
            icon={<Download size={15} stroke="currentColor" />}
            label="Export CSV"
            primary
            onClick={exportCsv}
          />
        </div>
      </div>

      <TabIndicator<ReportType>
        tabs={REPORT_TABS}
        active={type}
        onChange={setType}
        variant="pill"
        ariaLabel="Report type"
      />

      {type === 'Compliance Health' && (
        <Card>
          <CardHeader title="Compliance Health" subtitle="Per-framework readiness score" />
          <CardBody className="space-y-3">
            {(stats.data ?? []).length === 0 && (
              <p className="rounded-lg border border-dashed border-line bg-surface-subtle/40 px-4 py-8 text-center text-xs text-ink-muted">
                No frameworks available yet. Activate a framework to see its compliance score here.
              </p>
            )}
            {(stats.data ?? []).map((f: any) => (
              <div
                key={f.id}
                className="flex items-center justify-between rounded-lg border border-line bg-canvas/50 px-4 py-3"
              >
                <div>
                  <div className="text-sm font-semibold text-navy">{f.name}</div>
                  <div className="font-mono text-xs text-ink-muted tabular-nums">
                    {f.verified}/{f.applicable} verified · {f.score}%
                  </div>
                </div>
                <ComplianceRing score={f.score} size={42} />
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      {type === 'Control Status Summary' && (
        <Card>
          <CardHeader title="Control Status Summary" subtitle={`${controlCounts.total} controls tracked`} />
          <CardBody>
            <StackedBar
              segments={[
                { label: 'Implemented', value: controlCounts.implemented, color: 'emerald' },
                { label: 'In Progress', value: controlCounts.inProgress, color: 'amber' },
                { label: 'Under Review', value: controlCounts.needsReview, color: '#0C5E7B' },
                { label: 'Non-Compliant', value: controlCounts.nonCompliant, color: 'crimson' },
                { label: 'Not Started', value: controlCounts.notStarted, color: 'slate' },
              ]}
            />
          </CardBody>
        </Card>
      )}

      {type === 'Evidence Coverage' && (
        <Card>
          <CardHeader title="Evidence Coverage" />
          <CardBody className="grid grid-cols-1 gap-3 text-center sm:grid-cols-3">
            <div className="rounded-lg border border-line bg-canvas/50 p-4">
              <div className="font-display text-3xl text-emerald tabular-nums">
                <AnimatedNumber value={evidenceCoverage.withEvidence} />
              </div>
              <div className="mt-1 text-xs text-ink-muted">Controls with evidence</div>
            </div>
            <div className="rounded-lg border border-line bg-canvas/50 p-4">
              <div className="font-display text-3xl text-crimson tabular-nums">
                <AnimatedNumber value={evidenceCoverage.withoutEvidence} />
              </div>
              <div className="mt-1 text-xs text-ink-muted">Controls without evidence</div>
            </div>
            <div className="rounded-lg border border-line bg-canvas/50 p-4">
              <div className="font-display text-3xl text-navy tabular-nums">
                <AnimatedNumber value={evidenceCoverage.total} />
              </div>
              <div className="mt-1 text-xs text-ink-muted">Total controls</div>
            </div>
          </CardBody>
        </Card>
      )}

      {type === 'Risk Summary' && (
        <Card>
          <CardHeader title="Risk Summary" subtitle={`${openRisks.length} open`} />
          <CardBody className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ['critical', 'text-crimson bg-crimson-light border-crimson/20'],
                ['high', 'text-amber bg-amber-light border-amber/20'],
                ['medium', 'text-accent bg-accent-light border-accent/20'],
                ['low', 'text-emerald bg-emerald-light border-emerald/20'],
              ] as const
            ).map(([k, cls]) => (
              <div key={k} className={`rounded-lg border p-4 text-center ${cls}`}>
                <div className="font-display text-3xl tabular-nums">
                  <AnimatedNumber value={openRisks.filter((x: any) => x.severity === k).length} />
                </div>
                <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider">{k}</div>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      {type === 'Task Progress' && (
        <Card>
          <CardHeader title="Task & Remediation Progress" />
          <CardBody className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['todo', 'Open'],
              ['in_progress', 'In Progress'],
              ['pending_review', 'Pending Review'],
              ['approved', 'Approved'],
              ['done', 'Closed'],
              ['blocked', 'Blocked'],
            ].map(([s, l]) => (
              <div key={s} className="rounded-lg border border-line bg-canvas/50 p-3 text-center">
                <div className="font-display text-2xl text-navy tabular-nums">
                  <AnimatedNumber value={tasks.data?.filter((x: any) => x.status === s).length ?? 0} />
                </div>
                <div className="mt-0.5 text-xs text-ink-muted">{l}</div>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <AuditReportCard frameworks={activatedFrameworks} />

      {/* Framework Evidence Pack Export (§7) */}
      <Card>
        <CardHeader
          title="Automated evidence pack"
          subtitle="Auditor package per framework with automated check results, rule versions, SHA-256 hashes, verification guide, and manual controls (secrets excluded)."
          action={<FileCheck2 size={18} stroke="currentColor" className="text-accent" />}
        />
        <CardBody className="space-y-4">
          {packError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-crimson/30 bg-crimson-light px-3.5 py-2.5 text-xs text-crimson"
            >
              <AlertTriangle size={14} stroke="currentColor" />
              <span>{packError}</span>
            </div>
          )}
          {activatedFrameworks.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Activate a framework first to export an auditor evidence pack.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Select framework for evidence pack">
                {activatedFrameworks.map((fw: any) => {
                  const active = selectedPackFramework?.id === fw.id;
                  return (
                    <button
                      key={fw.id}
                      type="button"
                      onClick={() => setPackFrameworkId(fw.id)}
                      className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors focus-ring ${
                        active
                          ? 'border-accent bg-accent-light font-semibold text-accent-dark'
                          : 'border-line bg-surface text-ink-secondary hover:border-navy hover:text-navy'
                      }`}
                    >
                      {fw.name}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => handleEvidencePack('pdf')}
                  loading={packBusy === 'pdf'}
                  disabled={!!packBusy}
                >
                  <Download size={14} stroke="currentColor" />
                  Evidence Pack PDF
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleEvidencePack('csv')}
                  loading={packBusy === 'csv'}
                  disabled={!!packBusy}
                >
                  <Download size={14} stroke="currentColor" />
                  Evidence Pack CSV
                </Button>
              </div>
            </>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Scheduled Report" subtitle={`Current cadence: ${schedule === 'off' ? 'Off' : schedule}`} />
        <CardBody className="flex flex-wrap items-center gap-2.5">
          {(['off', 'weekly', 'monthly'] as const).map((f) => (
            <Button
              key={f}
              size="sm"
              variant={schedule === f ? 'primary' : 'secondary'}
              disabled={schedBusy}
              onClick={() => handleSchedule(f)}
              className="capitalize"
            >
              {f === 'off' ? 'Off' : f}
            </Button>
          ))}
          {schedNote && <span className="text-xs text-ink-secondary">{schedNote}</span>}
        </CardBody>
      </Card>
    </div>
  );
}