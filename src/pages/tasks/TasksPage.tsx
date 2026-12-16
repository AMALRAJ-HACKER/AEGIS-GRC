import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Plus, CheckSquare, ChevronRight, CalendarClock, ArrowUpDown } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { SortableList } from '@/components/motion/SortableList';
import { ExpandableCard } from '@/components/motion/ExpandableCard';
import { ExpandingActionButton } from '@/components/motion/ExpandingActionButton';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchTasks } from '@/services/api';
import { cleanTaskText } from '@/lib/taskMessages';
import { taskLabel, taskTone, priorityLabel, priorityTone, fmtDate, isOverdue } from '@/lib/format';

type Filter = 'mine' | 'all' | 'todo' | 'in_progress' | 'pending_review' | 'done' | 'blocked';
type SortBy = 'due' | 'priority' | 'recent';

const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export function TasksPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const navigate = useNavigate();

  const [filter, setFilter] = useState<Filter>('mine');
  const [sortBy, setSortBy] = useState<SortBy>('due');
  const [q, setQ] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['tasks', orgId],
    queryFn: () => fetchTasks(orgId),
    enabled: !!orgId,
  });

  const tasks = (data ?? []) as any[];

  const counts = useMemo(() => {
    const open = tasks.filter((t) => t.status !== 'done' && t.status !== 'approved');
    return {
      all: tasks.length,
      mine: open.filter((t) => !t.assigned_to || t.assigned_to === userId).length,
      todo: tasks.filter((t) => t.status === 'todo').length,
      in_progress: tasks.filter((t) => t.status === 'in_progress').length,
      pending_review: tasks.filter((t) => t.status === 'pending_review').length,
      done: tasks.filter((t) => t.status === 'done' || t.status === 'approved').length,
      blocked: tasks.filter((t) => t.status === 'blocked').length,
    };
  }, [tasks, userId]);

  const visible = useMemo(() => {
    let list = tasks;
    if (filter === 'mine') {
      list = list.filter(
        (t) => (!t.assigned_to || t.assigned_to === userId) && t.status !== 'done' && t.status !== 'approved',
      );
    } else if (filter === 'done') {
      list = list.filter((t) => t.status === 'done' || t.status === 'approved');
    } else if (filter !== 'all') {
      list = list.filter((t) => t.status === filter);
    }

    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((t) =>
        `${t.title} ${t.description ?? ''} ${t.assignee?.full_name ?? ''}`.toLowerCase().includes(needle),
      );
    }

    return [...list].sort((a, b) => {
      if (sortBy === 'due') {
        const da = a.due_date ? new Date(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.due_date ? new Date(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        return da - db;
      }
      if (sortBy === 'priority') {
        return (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
      }
      return new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime();
    });
  }, [tasks, filter, q, userId, sortBy]);

  if (isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading tasks">
        <div className="flex items-end justify-between border-b border-line pb-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-36" />
            <Skeleton className="h-4 w-56" />
          </div>
          <Skeleton className="h-9 w-28" />
        </div>
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">Tasks</h1>
          <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
            <AnimatedNumber value={counts.mine} /> assigned to you · {counts.all} total in workspace
          </p>
        </div>
        <ExpandingActionButton
          icon={<Plus size={15} stroke="currentColor" />}
          label="New task"
          primary
          onClick={() => navigate('/tasks/new')}
        />
      </div>

      <TabIndicator<Filter>
        tabs={[
          { id: 'mine', label: 'My open', badge: counts.mine },
          { id: 'all', label: 'All', badge: counts.all },
          { id: 'todo', label: 'Open', badge: counts.todo },
          { id: 'in_progress', label: 'In progress', badge: counts.in_progress },
          { id: 'pending_review', label: 'Review', badge: counts.pending_review },
          { id: 'blocked', label: 'Blocked', badge: counts.blocked },
          { id: 'done', label: 'Closed', badge: counts.done },
        ]}
        active={filter}
        onChange={setFilter}
        ariaLabel="Filter tasks"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tasks or assignee…"
            className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-ring"
          />
        </div>
        <div className="flex items-center gap-2 text-xs">
          <ArrowUpDown size={13} className="text-ink-muted" />
          <TabIndicator<SortBy>
            tabs={[
              { id: 'due', label: 'Due date' },
              { id: 'priority', label: 'Priority' },
              { id: 'recent', label: 'Newest' },
            ]}
            active={sortBy}
            onChange={setSortBy}
            variant="pill"
            ariaLabel="Sort tasks"
          />
        </div>
      </div>

      {isError ? (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="text-sm font-semibold text-navy">Could not load tasks</p>
            <Button className="mt-4" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </CardBody>
        </Card>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<CheckSquare size={22} stroke="currentColor" />}
          title={counts.all === 0 ? 'No tasks yet' : 'Nothing in this view'}
          message={
            counts.all === 0
              ? 'Create a task to assign remediation work to your team.'
              : 'Switch tabs or clear the search to see other tasks.'
          }
          action={
            counts.all === 0 ? (
              <Button size="sm" onClick={() => navigate('/tasks/new')}>
                Create task
              </Button>
            ) : undefined
          }
        />
      ) : (
        <SortableList
          items={visible}
          keyExtractor={(t) => t.id}
          className="space-y-2.5"
          renderItem={(t) => {
            const overdue = isOverdue(t.due_date) && t.status !== 'done' && t.status !== 'approved';
            const title = cleanTaskText(t.title) || 'Untitled task';
            const desc = cleanTaskText(t.description) || '';
            return (
              <ExpandableCard
                accessibilityLabel={`Inspect task ${title}`}
                header={
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        t.status === 'done' || t.status === 'approved'
                          ? 'bg-emerald'
                          : t.status === 'blocked'
                            ? 'bg-crimson'
                            : t.status === 'in_progress'
                              ? 'bg-amber2'
                              : 'bg-accent'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-navy">{title}</p>
                        <Badge label={priorityLabel(t.priority)} tone={priorityTone(t.priority)} />
                        <Badge label={taskLabel(t.status)} tone={taskTone(t.status)} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-ink-muted tabular-nums">
                        <span className="font-sans">{t.assignee?.full_name ?? 'Unassigned'}</span>
                        <span className={overdue ? 'inline-flex items-center gap-1 font-semibold text-crimson' : 'inline-flex items-center gap-1'}>
                          <CalendarClock size={12} /> {t.due_date ? fmtDate(t.due_date) : 'No due date'}
                          {overdue ? ' · overdue' : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                }
              >
                <div className="space-y-3">
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    {desc || 'No description recorded for this task.'}
                  </p>
                  {t.risk?.title && (
                    <p className="text-xs text-ink-muted">
                      Linked risk: <span className="font-semibold text-navy">{t.risk.title}</span>
                    </p>
                  )}
                  <div className="flex justify-end border-t border-line pt-2.5">
                    <Button size="sm" variant="secondary" onClick={() => navigate(`/tasks/${t.id}`)}>
                      Open task <ChevronRight size={13} />
                    </Button>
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
