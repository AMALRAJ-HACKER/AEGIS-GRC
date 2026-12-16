import { useEffect, useMemo, useState } from 'react';
import { Search, Plus, Boxes, Trash2, Laptop, Server, Cloud, Smartphone } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/States';
import { TabIndicator } from '@/components/motion/TabIndicator';
import { SortableList } from '@/components/motion/SortableList';
import { ExpandableCard } from '@/components/motion/ExpandableCard';
import { ExpandingActionButton } from '@/components/motion/ExpandingActionButton';
import { UndoToast } from '@/components/motion/UndoToast';
import { useUndoableAction } from '@/components/motion/useUndoableAction';

export type AssetType = 'laptop' | 'server' | 'cloud' | 'mobile' | 'other';
export type Criticality = 'critical' | 'high' | 'medium' | 'low';

export interface Asset {
  id: string;
  name: string;
  type: AssetType;
  owner: string;
  criticality: Criticality;
  status: 'active' | 'retired' | 'maintenance';
  notes?: string;
}

const STORAGE_KEY = 'aegis-assets-v1';

const SEED: Asset[] = [
  { id: 'a1', name: 'Production API cluster', type: 'cloud', owner: 'IT / Security', criticality: 'critical', status: 'active' },
  { id: 'a2', name: 'Finance file server', type: 'server', owner: 'Finance', criticality: 'high', status: 'active' },
  { id: 'a3', name: 'HR laptops (batch 2025)', type: 'laptop', owner: 'People Ops', criticality: 'medium', status: 'active' },
  { id: 'a4', name: 'Executive mobiles', type: 'mobile', owner: 'Leadership', criticality: 'high', status: 'maintenance' },
];

const TYPE_ICON: Record<AssetType, typeof Boxes> = {
  laptop: Laptop,
  server: Server,
  cloud: Cloud,
  mobile: Smartphone,
  other: Boxes,
};

const critTone = (c: Criticality) =>
  c === 'critical' ? 'critical' : c === 'high' ? 'warning' : c === 'medium' ? 'info' : 'success';

const statusTone = (s: string) => (s === 'active' ? 'success' : s === 'maintenance' ? 'warning' : 'neutral');

export function AssetsPage() {
  const [assets, setAssets] = useState<Asset[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Asset[];
    } catch {
      /* ignore corrupt storage */
    }
    return SEED;
  });
  const [pendingRemovedIds, setPendingRemovedIds] = useState<Set<string>>(new Set());
  const { activeToast, scheduleAction, undo } = useUndoableAction<Asset>();

  const [tab, setTab] = useState<'all' | 'active' | 'maintenance' | 'retired'>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Omit<Asset, 'id'>>({
    name: '',
    type: 'laptop',
    owner: '',
    criticality: 'medium',
    status: 'active',
    notes: '',
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(assets));
    } catch {
      /* storage may be unavailable */
    }
  }, [assets]);

  const activeAssets = useMemo(
    () => assets.filter((a) => !pendingRemovedIds.has(a.id)),
    [assets, pendingRemovedIds],
  );

  const counts = useMemo(
    () => ({
      all: activeAssets.length,
      active: activeAssets.filter((a) => a.status === 'active').length,
      maintenance: activeAssets.filter((a) => a.status === 'maintenance').length,
      retired: activeAssets.filter((a) => a.status === 'retired').length,
    }),
    [activeAssets],
  );

  const visible = useMemo(() => {
    let list = activeAssets;
    if (tab !== 'all') list = list.filter((a) => a.status === tab);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((a) => `${a.name} ${a.owner} ${a.type}`.toLowerCase().includes(needle));
    }
    return list;
  }, [activeAssets, tab, q]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setAssets((prev) => [{ ...form, id: crypto.randomUUID?.() ?? String(Date.now()) }, ...prev]);
    setForm({ name: '', type: 'laptop', owner: '', criticality: 'medium', status: 'active', notes: '' });
    setOpen(false);
  };

  const handleRemove = (a: Asset, index: number) => {
    setPendingRemovedIds((prev) => new Set(prev).add(a.id));
    scheduleAction({
      id: a.id,
      item: a,
      index,
      label: `Removed "${a.name}"`,
      windowMs: 6000,
      onCommit: (removed) => {
        setAssets((prev) => prev.filter((item) => item.id !== removed.id));
        setPendingRemovedIds((prev) => {
          const next = new Set(prev);
          next.delete(removed.id);
          return next;
        });
      },
    });
  };

  const handleUndo = () => {
    const restored = undo();
    if (!restored) return;
    setPendingRemovedIds((prev) => {
      const next = new Set(prev);
      next.delete(restored.id);
      return next;
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">Assets</h1>
          <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
            {counts.all} assets · {counts.active} active · {counts.maintenance} in maintenance
          </p>
        </div>
        <ExpandingActionButton
          icon={<Plus size={15} stroke="currentColor" />}
          label="Add asset"
          primary
          onClick={() => setOpen(true)}
        />
      </div>

      <TabIndicator<'all' | 'active' | 'maintenance' | 'retired'>
        tabs={[
          { id: 'all', label: 'All', badge: counts.all },
          { id: 'active', label: 'Active', badge: counts.active },
          { id: 'maintenance', label: 'Maintenance', badge: counts.maintenance },
          { id: 'retired', label: 'Retired', badge: counts.retired },
        ]}
        active={tab}
        onChange={setTab}
        ariaLabel="Filter assets"
      />

      <div className="relative max-w-sm">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search assets…"
          className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-ring"
        />
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<Boxes size={22} stroke="currentColor" />}
          title={activeAssets.length === 0 ? 'No assets tracked yet' : 'No assets match this view'}
          message={
            activeAssets.length === 0
              ? 'Add the systems, devices and cloud services that support your controls.'
              : 'Try a different tab or clear the search.'
          }
          action={
            activeAssets.length === 0 ? (
              <Button size="sm" onClick={() => setOpen(true)}>
                Add asset
              </Button>
            ) : undefined
          }
        />
      ) : (
        <SortableList
          items={visible}
          keyExtractor={(a) => a.id}
          className="space-y-2.5"
          renderItem={(a, index) => {
            const Icon = TYPE_ICON[a.type] ?? Boxes;
            return (
              <ExpandableCard
                accessibilityLabel={`Inspect asset ${a.name}`}
                header={
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-subtle text-navy">
                        <Icon size={17} strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-navy">{a.name}</div>
                        <div className="truncate text-xs text-ink-muted">
                          {a.type} · {a.owner || 'Unassigned'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge label={a.criticality} tone={critTone(a.criticality) as any} />
                      <Badge label={a.status} tone={statusTone(a.status) as any} />
                    </div>
                  </div>
                }
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                    <div>
                      <div className="font-semibold text-ink-muted">Asset type</div>
                      <div className="mt-0.5 capitalize text-navy">{a.type}</div>
                    </div>
                    <div>
                      <div className="font-semibold text-ink-muted">Responsible owner</div>
                      <div className="mt-0.5 text-ink-secondary">{a.owner || 'Unassigned'}</div>
                    </div>
                    <div>
                      <div className="font-semibold text-ink-muted">Notes</div>
                      <div className="mt-0.5 text-ink-secondary">{a.notes || 'None recorded'}</div>
                    </div>
                  </div>
                  <div className="flex justify-end border-t border-line pt-2.5">
                    <Button size="sm" variant="danger" onClick={() => handleRemove(a, index)}>
                      <Trash2 size={13} stroke="currentColor" /> Remove
                    </Button>
                  </div>
                </div>
              </ExpandableCard>
            );
          }}
        />
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add asset">
        <form onSubmit={add} className="space-y-4">
          <Input
            label="Asset name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Production API cluster"
          />
          <Select
            label="Type"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value as AssetType })}
          >
            <option value="laptop">Laptop</option>
            <option value="server">Server</option>
            <option value="cloud">Cloud service</option>
            <option value="mobile">Mobile device</option>
            <option value="other">Other</option>
          </Select>
          <Input
            label="Owner"
            value={form.owner}
            onChange={(e) => setForm({ ...form, owner: e.target.value })}
            placeholder="Team or person responsible"
          />
          <Select
            label="Criticality"
            value={form.criticality}
            onChange={(e) => setForm({ ...form, criticality: e.target.value as Criticality })}
          >
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>
          <Select
            label="Status"
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value as Asset['status'] })}
          >
            <option value="active">Active</option>
            <option value="maintenance">Maintenance</option>
            <option value="retired">Retired</option>
          </Select>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save asset
            </Button>
          </div>
        </form>
      </Modal>

      <UndoToast entry={activeToast} onUndo={handleUndo} />
    </div>
  );
}
