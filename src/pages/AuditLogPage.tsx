import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText, Download, Search } from 'lucide-react';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchActivity } from '@/services/api';
import { Card } from '@/components/ui/Card';
import { Skeleton, EmptyState } from '@/components/ui/States';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { ExpandingActionButton } from '@/components/motion/ExpandingActionButton';
import { SortableList } from '@/components/motion/SortableList';
import { downloadCsv, fmtDateTime } from '@/lib/format';

type ResourceFilter =
  | 'all'
  | 'control'
  | 'risk'
  | 'evidence'
  | 'task'
  | 'framework'
  | 'agent_action'
  | 'system';

const TABS: Array<{ id: ResourceFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'control', label: 'Control' },
  { id: 'risk', label: 'Risk' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'task', label: 'Task' },
  { id: 'framework', label: 'Framework' },
  { id: 'agent_action', label: 'Approvals' },
  { id: 'system', label: 'System' },
];

export function AuditLogPage() {
  const { orgId } = useCurrentOrg().data ?? { orgId: '' };
  const [filter, setFilter] = useState<ResourceFilter>('all');
  const [q, setQ] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['activity', orgId],
    queryFn: () => fetchActivity(orgId),
    enabled: !!orgId,
  });

  const list = useMemo(() => {
    let items = (data ?? []) as any[];
    if (filter !== 'all') items = items.filter((a) => a.resource_type === filter);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      items = items.filter((a) =>
        `${a.action} ${a.resource_type} ${a.actor?.full_name ?? ''}`.toLowerCase().includes(needle),
      );
    }
    return items;
  }, [data, filter, q]);

  const exportCsv = () => {
    downloadCsv(
      'aegis-audit-log.csv',
      list.map((a: any) => ({
        timestamp: a.created_at,
        actor: a.actor?.full_name ?? '—',
        action: a.action,
        resource_type: a.resource_type,
        resource_id: a.resource_id ?? '',
      })),
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading audit log">
        <div className="flex items-end justify-between border-b border-line pb-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-4 w-64" />
          </div>
          <Skeleton className="h-9 w-28" />
        </div>
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">Audit Log</h1>
          <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
            {list.length} {list.length === 1 ? 'entry' : 'entries'} shown
          </p>
        </div>
        <ExpandingActionButton
          icon={<Download size={15} stroke="currentColor" />}
          label="Export CSV"
          primary
          onClick={exportCsv}
        />
      </div>

      <TabIndicator<ResourceFilter>
        tabs={TABS}
        active={filter}
        onChange={setFilter}
        ariaLabel="Filter audit log by resource type"
      />

      <div className="relative max-w-sm">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search actions, resource types, or actors…"
          className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-ring"
        />
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={<ScrollText size={22} stroke="currentColor" />}
          title="No activity yet"
          message="Workspace changes, control reviews, and agent approvals will appear here."
        />
      ) : (
        <Card className="overflow-hidden">
          <SortableList
            items={list}
            keyExtractor={(a) => a.id}
            className="divide-y divide-line"
            renderItem={(a) => (
              <div className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-navy">{a.actor?.full_name ?? 'System'}</span>
                  <span className="capitalize text-ink-secondary">{String(a.action ?? '').replace(/_/g, ' ')}</span>
                  <span className="rounded border border-line bg-surface-subtle px-2 py-0.5 font-mono text-[11px] uppercase text-navy">
                    {a.resource_type === 'agent_action' ? 'approvals' : a.resource_type}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
                  {fmtDateTime(a.created_at)}
                </span>
              </div>
            )}
          />
        </Card>
      )}
    </div>
  );
}
