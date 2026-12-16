import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Plus, FolderOpen, FileText, ChevronRight, CalendarClock, Cpu, ArrowUpDown } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { SortableList } from '@/components/motion/SortableList';
import { ExpandingActionButton } from '@/components/motion/ExpandingActionButton';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchEvidence } from '@/services/api';
import { isAutomatedEvidence, hasFetchError, checkSource } from '@/lib/checkEngine';
import { evidenceHealth, healthLabel, healthTone, fmtBytes, fmtDate } from '@/lib/format';

type Filter = 'all' | 'automated' | 'valid' | 'expiring' | 'expired' | 'none';
type SortBy = 'recent' | 'expiry';

export function EvidencePage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const navigate = useNavigate();

  const [filter, setFilter] = useState<Filter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('recent');
  const [q, setQ] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['evidence', orgId],
    queryFn: () => fetchEvidence(orgId),
    enabled: !!orgId,
  });

  const items = (data ?? []) as any[];

  const enriched = useMemo(
    () =>
      items.map((e) => ({
        ...e,
        automated: isAutomatedEvidence(e),
        fetchError: isAutomatedEvidence(e) ? hasFetchError(e.raw_payload) : false,
        health: evidenceHealth(e.expiry_date),
      })),
    [items],
  );

  const counts = useMemo(
    () => ({
      all: enriched.length,
      automated: enriched.filter((e) => e.automated).length,
      valid: enriched.filter((e) => !e.automated && e.health === 'valid').length,
      expiring: enriched.filter((e) => !e.automated && e.health === 'expiring').length,
      expired: enriched.filter((e) => !e.automated && e.health === 'expired').length,
      none: enriched.filter((e) => !e.automated && e.health === 'none').length,
    }),
    [enriched],
  );

  const visible = useMemo(() => {
    let list = enriched;
    if (filter === 'automated') list = list.filter((e) => e.automated);
    else if (filter !== 'all') list = list.filter((e) => !e.automated && e.health === filter);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((e) =>
        `${e.title} ${e.description ?? ''} ${e.file_name ?? ''} ${e.source ?? ''} ${e.account_repo_id ?? ''} ${e.uploader?.full_name ?? ''}`
          .toLowerCase()
          .includes(needle),
      );
    }
    if (sortBy === 'expiry') {
      return [...list].sort((a, b) => {
        const at = a.expiry_date ? new Date(a.expiry_date).getTime() : Number.MAX_SAFE_INTEGER;
        const bt = b.expiry_date ? new Date(b.expiry_date).getTime() : Number.MAX_SAFE_INTEGER;
        return at - bt;
      });
    }
    return [...list].sort(
      (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
    );
  }, [enriched, filter, q, sortBy]);

  if (isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading evidence library">
        <div className="flex items-end justify-between border-b border-line pb-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-52" />
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>
        <Skeleton className="h-11 w-full" />
        <div className="space-y-2.5">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            Evidence Library
          </h1>
          <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
            {counts.all} items · {counts.automated} automated · {counts.expiring} expiring soon · {counts.expired} expired
          </p>
        </div>
        <ExpandingActionButton
          icon={<Plus size={15} stroke="currentColor" />}
          label="Upload evidence"
          primary
          onClick={() => navigate('/evidence/upload')}
        />
      </div>

      <TabIndicator<Filter>
        tabs={[
          { id: 'all', label: 'All', badge: counts.all },
          { id: 'automated', label: 'Automated', badge: counts.automated },
          { id: 'valid', label: 'Valid', badge: counts.valid },
          { id: 'expiring', label: 'Expiring soon', badge: counts.expiring },
          { id: 'expired', label: 'Expired', badge: counts.expired },
          { id: 'none', label: 'No expiry', badge: counts.none },
        ]}
        active={filter}
        onChange={setFilter}
        ariaLabel="Filter evidence by status"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search evidence, source, or uploader…"
            className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-ring"
          />
        </div>
        <div className="flex items-center gap-2 text-xs">
          <ArrowUpDown size={13} className="text-ink-muted" />
          <span className="font-medium text-ink-muted">Sort</span>
          <TabIndicator<SortBy>
            tabs={[
              { id: 'recent', label: 'Newest' },
              { id: 'expiry', label: 'Expiry date' },
            ]}
            active={sortBy}
            onChange={setSortBy}
            variant="pill"
            ariaLabel="Sort evidence"
          />
        </div>
      </div>

      {isError ? (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="text-sm font-semibold text-navy">Could not load evidence</p>
            <Button className="mt-4" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </CardBody>
        </Card>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<FolderOpen size={22} stroke="currentColor" />}
          title={counts.all === 0 ? 'No evidence uploaded yet' : 'No evidence matches this view'}
          message={
            counts.all === 0
              ? 'Upload policies, screenshots and certificates or connect an integration to gather automated evidence.'
              : 'Try another filter or clear your search query.'
          }
          action={
            counts.all === 0 ? (
              <Button size="sm" onClick={() => navigate('/evidence/upload')}>
                Upload evidence
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <SortableList
            items={visible}
            keyExtractor={(e) => e.id}
            className="divide-y divide-line"
            renderItem={(e) => (
              <Link
                to={`/evidence/${e.id}`}
                className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-surface-subtle/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-subtle text-navy">
                    {e.automated ? <Cpu size={17} strokeWidth={1.75} /> : <FileText size={17} strokeWidth={1.75} />}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-navy">{e.title}</span>
                      {e.automated ? (
                        <>
                          <Badge label="Automated" tone="info" />
                          {e.fetchError && <Badge label="FETCH FAILED" tone="critical" />}
                        </>
                      ) : (
                        <Badge label={healthLabel(e.health)} tone={healthTone(e.health) as any} />
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-secondary">
                      {e.automated
                        ? `${checkSource(e.source)} · ${e.account_repo_id ?? 'Automated scan index'}`
                        : e.description || e.file_name || 'No description'}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-4 font-mono text-[11px] text-ink-muted tabular-nums sm:justify-end">
                  {e.automated ? (
                    <span>{fmtDate(e.captured_at ?? e.created_at)}</span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock size={12} /> {e.expiry_date ? fmtDate(e.expiry_date) : 'No expiry'}
                      </span>
                      <span>{fmtBytes(e.file_size)}</span>
                    </>
                  )}
                  <ChevronRight size={15} className="text-ink-muted" />
                </div>
              </Link>
            )}
          />
        </Card>
      )}
    </div>
  );
}
