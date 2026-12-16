import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCheck,
  AlertTriangle,
  CheckSquare,
  FileText,
  Sparkles,
  Bot,
  ChevronRight,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { ExpandableCard } from '@/components/motion/ExpandableCard';
import { SortableList } from '@/components/motion/SortableList';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchNotifications, markAllRead, markRead } from '@/services/api';
import { timeAgo } from '@/lib/format';

type TabKey = 'all' | 'task' | 'risk' | 'evidence' | 'agent_action' | 'system';

const ICONS: Record<string, typeof Bell> = {
  task: CheckSquare,
  task_overdue: CheckSquare,
  risk: AlertTriangle,
  evidence: FileText,
  agent_action: Bot,
  ai: Sparkles,
};

const RESOURCE_ROUTES: Record<string, string> = {
  task: 'tasks',
  incident: 'incidents',
  privacy_request: 'privacy-requests',
  risk: 'risks',
  evidence: 'evidence',
  framework: 'frameworks',
  control: 'controls',
  agent_action: 'agents',
};

function matchesTab(n: any, tab: TabKey): boolean {
  if (tab === 'all') return true;
  if (tab === 'task') return n.type === 'task' || n.type === 'task_overdue' || n.resource_type === 'task';
  if (tab === 'risk') return n.type === 'risk' || n.resource_type === 'risk';
  if (tab === 'evidence') return n.type === 'evidence' || n.resource_type === 'evidence';
  if (tab === 'agent_action') return n.type === 'agent_action' || n.resource_type === 'agent_action';
  return (
    n.type !== 'task' &&
    n.type !== 'task_overdue' &&
    n.resource_type !== 'task' &&
    n.type !== 'risk' &&
    n.resource_type !== 'risk' &&
    n.type !== 'evidence' &&
    n.resource_type !== 'evidence' &&
    n.type !== 'agent_action' &&
    n.resource_type !== 'agent_action'
  );
}

export function NotificationsPage() {
  const { data: orgCtx } = useCurrentOrg();
  const userId = orgCtx?.userId ?? '';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['notifications', userId],
    queryFn: () => fetchNotifications(userId),
    enabled: !!userId,
  });

  const readAll = useMutation({
    mutationFn: () => markAllRead(userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications', userId] }),
  });

  const readMany = useMutation({
    mutationFn: (ids: string | string[]) => markRead(ids),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications', userId] }),
  });

  const items = (data ?? []) as any[];
  const unread = items.filter((n) => !n.is_read).length;

  const filtered = useMemo(() => items.filter((n) => matchesTab(n, tab)), [items, tab]);

  const targetRoute = (n: any) => {
    if (n.resource_type === 'agent_action') return '/agents';
    if (!n.resource_id) return '/dashboard';
    return `/${RESOURCE_ROUTES[n.resource_type] ?? n.resource_type ?? 'dashboard'}/${n.resource_id}`;
  };

  if (isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading notifications">
        <div className="flex items-end justify-between border-b border-line pb-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-4 w-36" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {unread > 0 ? (
              <>
                <span className="font-mono font-medium text-navy tabular-nums">
                  <AnimatedNumber value={unread} />
                </span>{' '}
                unread
              </>
            ) : (
              'You are all caught up'
            )}
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={unread === 0 || readAll.isPending}
          loading={readAll.isPending}
          onClick={() => readAll.mutate()}
        >
          <CheckCheck size={15} stroke="currentColor" /> Mark all read
        </Button>
      </div>

      <TabIndicator<TabKey>
        tabs={[
          { id: 'all', label: 'All', badge: items.length },
          { id: 'task', label: 'Tasks', badge: items.filter((n) => matchesTab(n, 'task')).length },
          { id: 'risk', label: 'Risks', badge: items.filter((n) => matchesTab(n, 'risk')).length },
          { id: 'evidence', label: 'Evidence', badge: items.filter((n) => matchesTab(n, 'evidence')).length },
          { id: 'agent_action', label: 'Approvals', badge: items.filter((n) => matchesTab(n, 'agent_action')).length },
          { id: 'system', label: 'System', badge: items.filter((n) => matchesTab(n, 'system')).length },
        ]}
        active={tab}
        onChange={setTab}
        ariaLabel="Filter notifications by category"
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Bell size={22} stroke="currentColor" />}
          title={items.length === 0 ? 'No notifications' : 'No notifications in this category'}
          message="Task assignments, risk escalations, overdue rollups, and approval prompts appear here."
        />
      ) : (
        <SortableList
          items={filtered}
          keyExtractor={(n) => n.id}
          className="space-y-2.5"
          renderItem={(n) => {
            const Icon = ICONS[n.type] ?? ICONS[n.resource_type] ?? Bell;
            const occ = Number(n.occurrence_count ?? 1);
            const ids: string[] = Array.isArray(n.ids) && n.ids.length ? n.ids : [n.id];
            return (
              <ExpandableCard
                accessibilityLabel={n.title}
                onToggle={(open) => {
                  if (open && !n.is_read) {
                    readMany.mutate(ids);
                  }
                }}
                header={
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                        n.is_read
                          ? 'border-line bg-surface-subtle text-ink-muted'
                          : 'border-accent/25 bg-accent-light text-accent-dark'
                      }`}
                    >
                      <Icon size={16} strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className={`truncate text-sm ${n.is_read ? 'font-medium text-navy' : 'font-semibold text-navy'}`}>
                          {n.title}
                        </p>
                        {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />}
                        {occ > 1 && <Badge label={`Overdue ×${occ}`} tone="critical" />}
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                        {timeAgo(n.created_at)}
                      </p>
                    </div>
                  </div>
                }
              >
                <div className="space-y-3">
                  {n.body && <p className="text-sm leading-relaxed text-ink-secondary">{n.body}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-ink-muted">
                      {occ > 1 ? `Grouped ${occ} overdue alerts for this item` : `Type: ${n.type ?? 'notification'}`}
                    </span>
                    <div className="flex items-center gap-2">
                      {!n.is_read && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={readMany.isPending}
                          onClick={() => readMany.mutate(ids)}
                        >
                          Mark read
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          if (!n.is_read) readMany.mutate(ids);
                          navigate(targetRoute(n));
                        }}
                      >
                        Open item <ChevronRight size={13} />
                      </Button>
                    </div>
                  </div>
                </div>
              </ExpandableCard>
            );
          }}
        />
      )}
    </div>
  );
}
