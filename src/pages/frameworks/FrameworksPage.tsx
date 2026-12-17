import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, ShieldCheck, Plus, Check, Layers, Download } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { ComplianceRing } from '@/components/ui/Charts';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { ExpandingActionButton } from '@/components/motion/ExpandingActionButton';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchFrameworkCatalog, fetchFrameworkStats, activateFramework } from '@/services/api';
import { exportFrameworkEvidencePack } from '@/services/evidencePackExport';
import { canActivateFramework, isAnalyst } from '@/lib/permissions';
import { ScopeModal } from '@/components/frameworks/ScopeModal';
import { logActivity } from '@/lib/format';

type Tab = 'all' | 'active';

export function FrameworksPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const orgName = orgCtx?.org?.name ?? 'Workspace';
  const role = orgCtx?.role ?? 'staff';
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exportBusyId, setExportBusyId] = useState<string | null>(null);
  const [scopeTarget, setScopeTarget] = useState<{ id: string; name: string } | null>(null);

  const catalog = useQuery({ queryKey: ['frameworkCatalog'], queryFn: fetchFrameworkCatalog });
  const stats = useQuery({
    queryKey: ['frameworkStats', orgId],
    queryFn: () => fetchFrameworkStats(orgId),
    enabled: !!orgId,
  });

  const statById = useMemo(() => {
    const map = new Map<string, any>();
    (stats.data ?? []).forEach((s: any) => map.set(s.id, s));
    return map;
  }, [stats.data]);

  const activate = useMutation({
    mutationFn: async (framework: any) => {
      setBusyId(framework.id);
      const count = await activateFramework(orgId, framework.id);
      await logActivity(orgId, 'framework_activated', 'framework', framework.id, { controls: count });
      return count;
    },
    onSuccess: (_count, framework) => {
      queryClient.invalidateQueries({ queryKey: ['frameworkStats', orgId] });
      queryClient.invalidateQueries({ queryKey: ['activity', orgId] });
      // Supported frameworks ask their scoping questions straight away.
      if (framework.supportLevel === 'core') setScopeTarget({ id: framework.id, name: framework.name });
    },
    onSettled: () => setBusyId(null),
  });

  const handleExportPack = async (frameworkId: string) => {
    if (!orgId || exportBusyId) return;
    setExportBusyId(frameworkId);
    try {
      await exportFrameworkEvidencePack({ orgId, orgName, frameworkId, format: 'csv' });
      queryClient.invalidateQueries({ queryKey: ['activity', orgId] });
    } finally {
      setExportBusyId(null);
    }
  };

  const frameworks = useMemo(() => {
    let list = (catalog.data ?? []) as any[];
    if (tab === 'active') list = list.filter((f) => statById.get(f.id)?.activated);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((f) =>
        `${f.name} ${f.category ?? ''} ${f.description ?? ''}`.toLowerCase().includes(needle),
      );
    }
    return list;
  }, [catalog.data, tab, q, statById]);

  const coreFrameworks = frameworks.filter((f) => f.supportLevel === 'core');
  const previewFrameworks = frameworks.filter((f) => f.supportLevel !== 'core');

  const activeCount = (stats.data ?? []).filter((s: any) => s.activated).length;

  if (catalog.isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading frameworks">
        <div className="flex items-end justify-between border-b border-line pb-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-4 w-64" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </div>
    );
  }

  if (catalog.isError) {
    return (
      <Card>
        <CardBody className="py-12 text-center">
          <p className="text-sm font-semibold text-navy">Could not load the framework catalog</p>
          <p className="mt-1 text-xs text-ink-muted">Please check your connection and try again.</p>
          <Button className="mt-4" size="sm" onClick={() => catalog.refetch()}>
            Retry
          </Button>
        </CardBody>
      </Card>
    );
  }

  const renderCard = (f: any) => {
    const stat = statById.get(f.id);
    const isActive = !!stat?.activated;
    return (
      <Card key={f.id} className="flex flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-subtle text-navy">
              <ShieldCheck size={18} strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-navy">{f.name}</h3>
              <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                {f.version ? `v${f.version} · ` : ''}
                {f.controlCount ?? 0} controls
                {isActive && stat ? ` · ${stat.verified}/${stat.applicable} verified` : ''}
              </p>
            </div>
          </div>
          {isActive ? (
            <ComplianceRing score={stat?.score ?? 0} size={48} />
          ) : (
            <Badge label="Available" tone="info" />
          )}
        </div>

        <p className="mt-3 line-clamp-2 min-h-[32px] text-xs leading-relaxed text-ink-secondary">
          {f.description || 'No description provided.'}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {f.category && <Badge label={f.category} tone="neutral" />}
          {f.supportLevel === 'core' ? <Badge label="Supported" tone="success" /> : <Badge label="Preview" tone="warning" />}
          {isActive && stat?.needsEvidence > 0 && (
            <Badge label={`${stat.needsEvidence} need evidence`} tone="warning" />
          )}
          {isActive && (
            <Badge
              label={stat?.score >= 70 ? 'On track' : stat?.score >= 40 ? 'In progress' : 'At risk'}
              tone={stat?.score >= 70 ? 'success' : stat?.score >= 40 ? 'warning' : 'critical'}
            />
          )}
        </div>

        <div className="mt-4 flex items-center gap-2 border-t border-line pt-4">
          {isActive ? (
            <>
              <Button size="sm" className="flex-1" onClick={() => navigate(`/frameworks/${f.id}`)}>
                Open controls
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={exportBusyId === f.id}
                disabled={!!exportBusyId}
                title="Export evidence pack CSV"
                onClick={() => handleExportPack(f.id)}
              >
                <Download size={13} stroke="currentColor" /> Pack
              </Button>
              {f.supportLevel === 'core' && (
                <Button size="sm" variant="secondary" title="Choose which optional parts apply" onClick={() => setScopeTarget({ id: f.id, name: f.name })}>
                  Scope
                </Button>
              )}
              <Link to="/reports" className="px-1 text-xs font-semibold text-accent hover:underline">
                PDF
              </Link>
            </>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              disabled={!canActivateFramework(role) || busyId === f.id}
              loading={busyId === f.id}
              onClick={() => activate.mutate(f)}
              title={canActivateFramework(role) ? 'Activate framework' : 'Requires an administrator'}
            >
              <Check size={14} stroke="currentColor" /> Activate
            </Button>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            Frameworks
          </h1>
          <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
            <AnimatedNumber value={activeCount} /> activated · {(catalog.data ?? []).length} in catalog
          </p>
        </div>
        <ExpandingActionButton
          icon={<Plus size={15} stroke="currentColor" />}
          label="Add framework"
          primary
          onClick={() => navigate('/frameworks/add')}
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TabIndicator<Tab>
          tabs={[
            { id: 'all', label: 'All frameworks', badge: (catalog.data ?? []).length },
            { id: 'active', label: 'Activated', badge: activeCount },
          ]}
          active={tab}
          onChange={setTab}
          ariaLabel="Filter frameworks"
        />
        <div className="relative w-full sm:w-72">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search frameworks…"
            className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-ring"
          />
        </div>
      </div>

      {frameworks.length === 0 ? (
        <EmptyState
          icon={<Layers size={22} stroke="currentColor" />}
          title={tab === 'active' ? 'No activated frameworks' : 'No frameworks found'}
          message={
            tab === 'active'
              ? 'Activate a framework from the catalog to start assessing controls.'
              : 'Try a different search term, or add a custom framework.'
          }
          action={
            tab === 'active' ? (
              <Button size="sm" onClick={() => setTab('all')}>
                Browse catalog
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {coreFrameworks.length > 0 && (
            <section className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-navy">Fully supported</h2>
                <p className="text-xs text-ink-muted">
                  Complete controls, scoping, auditor evidence guidance and evidence-backed readiness scores.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {coreFrameworks.map(renderCard)}
              </div>
            </section>
          )}
          {previewFrameworks.length > 0 && (
            <section className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-navy">Preview</h2>
                <p className="text-xs text-ink-muted">
                  Full control list is loaded; scoping and evidence guidance are still being added.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {previewFrameworks.map(renderCard)}
              </div>
            </section>
          )}
        </>
      )}
      {scopeTarget && (
        <ScopeModal
          open
          onClose={() => setScopeTarget(null)}
          orgId={orgId}
          frameworkId={scopeTarget.id}
          frameworkName={scopeTarget.name}
          canEdit={isAnalyst(role)}
        />
      )}
    </div>
  );
}
