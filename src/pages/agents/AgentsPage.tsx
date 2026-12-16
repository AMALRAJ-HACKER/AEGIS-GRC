import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, X, Shield, SlidersHorizontal, CheckCircle2, AlertCircle } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { SortableList } from '@/components/motion/SortableList';
import { useCurrentOrg } from '@/hooks/useOrg';
import { timeAgo, fmtDate } from '@/lib/format';
import {
  approveAgentAction,
  fetchAgentActions,
  fetchAgentRuns,
  rejectAgentAction,
  runAgent,
  type AgentAction,
} from '@/services/agents';
import { fetchOrgFindings } from '@/services/pentest';

const actionLabel = (type: string) =>
  ({
    create_task: 'Evidence request task',
    update_risk: 'Risk triage',
    link_evidence: 'Evidence link',
    set_evidence_status: 'Evidence status',
    triage_pentest_finding: 'Pentest triage',
  } as any)[type] ?? type;

const actionTone = (type: string): 'info' | 'warning' | 'critical' | 'success' | 'default' =>
  type === 'triage_pentest_finding'
    ? 'critical'
    : type === 'create_task'
      ? 'warning'
      : type === 'update_risk'
        ? 'info'
        : 'success';

const statusTone = (status: string): 'success' | 'warning' | 'critical' | 'info' | 'default' =>
  status === 'completed' || status === 'applied'
    ? 'success'
    : status === 'failed'
      ? 'critical'
      : status === 'pending' || status === 'running'
        ? 'warning'
        : 'default';

export function AgentsPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const qc = useQueryClient();

  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runsQ = useQuery({ enabled: !!orgId, queryKey: ['agentRuns', orgId], queryFn: () => fetchAgentRuns(orgId) });
  const actionsQ = useQuery({ enabled: !!orgId, queryKey: ['agentActions', orgId], queryFn: () => fetchAgentActions(orgId) });
  const findingsQ = useQuery({ enabled: !!orgId, queryKey: ['pentestFindings', orgId], queryFn: () => fetchOrgFindings(orgId) });

  const actions = actionsQ.data ?? [];
  const pending = actions.filter((a) => a.status === 'pending');
  const applied = actions.filter((a) => a.status === 'applied');
  const rejected = actions.filter((a) => a.status === 'rejected');

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['agentRuns'] });
    qc.invalidateQueries({ queryKey: ['agentActions'] });
    qc.invalidateQueries({ queryKey: ['risks'] });
    qc.invalidateQueries({ queryKey: ['tasks'] });
    qc.invalidateQueries({ queryKey: ['evidence'] });
    qc.invalidateQueries({ queryKey: ['pentestFindings'] });
    qc.invalidateQueries({ queryKey: ['twinSnapshot'] });
  };

  const run = async (type: 'evidence' | 'risk' | 'pentest') => {
    if (!orgId || !userId) return;
    setError(null);
    setNotice(null);
    const findingIds = (findingsQ.data ?? []).filter((f) => f.status === 'open').map((f) => f.id);
    if (type === 'pentest' && !findingIds.length) {
      setError('No open pentest findings found. Import findings in Security Validation first.');
      return;
    }
    setBusy(type);
    try {
      const input = type === 'pentest' ? { finding_ids: findingIds } : {};
      const res = await runAgent(orgId, userId, type, input);
      refresh();
      setNotice(`${res.summary} (${res.actionCount} proposal${res.actionCount === 1 ? '' : 's'} added to inbox)`);
    } catch (e: any) {
      setError(e?.message ?? 'Agent run failed.');
    } finally {
      setBusy(null);
    }
  };

  const approve = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await approveAgentAction(id);
      refresh();
    } catch (e: any) {
      setError(e?.message ?? 'Could not apply proposal.');
    } finally {
      setBusy(null);
    }
  };

  const reject = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await rejectAgentAction(id, 'Rejected by reviewer');
      refresh();
    } catch (e: any) {
      setError(e?.message ?? 'Could not reject proposal.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            Agent Control Room
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Agents inspect evidence, risks, and pentest findings, then queue proposals for human approval before modifying anything.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/pentest">
            <Button variant="secondary" size="sm">
              <Shield size={14} /> Security Validation
            </Button>
          </Link>
          <Link to="/simulator">
            <Button variant="secondary" size="sm">
              <SlidersHorizontal size={14} /> What-If Simulator
            </Button>
          </Link>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded-card border border-line bg-surface">
        <div className="p-4">
          <p className="text-xs font-medium text-ink-muted">Awaiting approval</p>
          <p className="mt-1 font-display text-2xl text-navy tabular-nums">
            <AnimatedNumber value={pending.length} />
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-ink-muted">Applied changes</p>
          <p className="mt-1 font-display text-2xl text-accent tabular-nums">
            <AnimatedNumber value={applied.length} />
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-ink-muted">Rejected</p>
          <p className="mt-1 font-display text-2xl text-ink-secondary tabular-nums">
            <AnimatedNumber value={rejected.length} />
          </p>
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-card border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald">
          <CheckCircle2 size={15} className="shrink-0" /> {notice}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-card border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-crimson">
          <AlertCircle size={15} className="shrink-0" /> {error}
        </div>
      )}

      {/* Run Agents */}
      <Card>
        <CardHeader
          title="Run an agent"
          subtitle="Every run logs its rationale and confidence; nothing mutates workspace tables until approved"
        />
        <CardBody className="flex flex-wrap gap-2.5">
          <Button size="sm" loading={busy === 'evidence'} disabled={!!busy} onClick={() => run('evidence')}>
            <Bot size={14} /> Scan evidence gaps
          </Button>
          <Button size="sm" variant="secondary" loading={busy === 'risk'} disabled={!!busy} onClick={() => run('risk')}>
            Triage risk register
          </Button>
          <Button size="sm" variant="secondary" loading={busy === 'pentest'} disabled={!!busy} onClick={() => run('pentest')}>
            Map pentest findings
          </Button>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Approval Inbox */}
        <div className="space-y-3 xl:col-span-7">
          <h2 className="text-sm font-semibold text-navy">Approval inbox ({pending.length})</h2>
          {actionsQ.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : pending.length === 0 ? (
            <Card>
              <CardBody className="py-10 text-center text-xs text-ink-muted">
                No pending proposals. Run an agent above to generate recommendations.
              </CardBody>
            </Card>
          ) : (
            <SortableList<AgentAction>
              items={pending}
              keyExtractor={(a) => a.id}
              className="space-y-3"
              renderItem={(action) => (
                <Card className="p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge label={actionLabel(action.action_type)} tone={actionTone(action.action_type)} />
                    <Badge label={`${Math.round(Number(action.confidence) * 100)}% confidence`} tone="default" />
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-navy">{action.title}</h3>
                  {action.rationale && (
                    <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{action.rationale}</p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" loading={busy === action.id} disabled={!!busy} onClick={() => approve(action.id)}>
                      <Check size={13} /> Approve
                    </Button>
                    <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => reject(action.id)}>
                      <X size={13} /> Reject
                    </Button>
                  </div>
                </Card>
              )}
            />
          )}
        </div>

        {/* Recent Runs */}
        <div className="space-y-3 xl:col-span-5">
          <h2 className="text-sm font-semibold text-navy">Recent agent runs</h2>
          {runsQ.isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (runsQ.data ?? []).length === 0 ? (
            <Card>
              <CardBody className="py-10 text-center text-xs text-ink-muted">No agent runs recorded yet.</CardBody>
            </Card>
          ) : (
            <Card className="divide-y divide-line overflow-hidden">
              {(runsQ.data ?? []).slice(0, 10).map((runItem) => (
                <div key={runItem.id} className="space-y-1.5 px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge label={runItem.agent_type} tone="info" />
                      <Badge label={runItem.status} tone={statusTone(runItem.status)} />
                    </div>
                    <span className="font-mono text-xs text-ink-muted tabular-nums">
                      {timeAgo(runItem.created_at)}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    {runItem.summary ?? runItem.error ?? 'Running…'}
                  </p>
                  {runItem.model && (
                    <p className="font-mono text-[11px] text-ink-muted">
                      {runItem.model} · {fmtDate(runItem.created_at)}
                    </p>
                  )}
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
