import { useEffect, useMemo, useState } from 'react';
import { Search, Plus, Building2, Trash2, ShieldCheck, ShieldAlert } from 'lucide-react';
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

type Criticality = 'critical' | 'high' | 'medium' | 'low';
type VendorStatus = 'active' | 'under_review' | 'offboarded';

interface Vendor {
  id: string;
  name: string;
  service: string;
  category: string;
  criticality: Criticality;
  status: VendorStatus;
  contact: string;
  dpaSigned: boolean;
}

const STORAGE_KEY = 'aegis-vendors-v1';

const SEED: Vendor[] = [
  { id: 'v1', name: 'Supabase', service: 'Database & authentication', category: 'Cloud infrastructure', criticality: 'critical', status: 'active', contact: 'support@supabase.io', dpaSigned: true },
  { id: 'v2', name: 'Vercel', service: 'Web hosting & CDN', category: 'Cloud infrastructure', criticality: 'high', status: 'active', contact: 'support@vercel.com', dpaSigned: true },
  { id: 'v3', name: 'Stripe', service: 'Payments', category: 'Finance', criticality: 'high', status: 'under_review', contact: 'support@stripe.com', dpaSigned: false },
  { id: 'v4', name: 'Google Workspace', service: 'Email & collaboration', category: 'Productivity', criticality: 'medium', status: 'active', contact: 'admin@company.com', dpaSigned: true },
];

const critTone = (c: Criticality) =>
  c === 'critical' ? 'critical' : c === 'high' ? 'warning' : c === 'medium' ? 'info' : 'success';

const statusTone = (s: VendorStatus) =>
  s === 'active' ? 'success' : s === 'under_review' ? 'warning' : 'neutral';

export function VendorsPage() {
  const [vendors, setVendors] = useState<Vendor[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Vendor[];
    } catch {
      /* ignore corrupt storage */
    }
    return SEED;
  });
  const [pendingRemovedIds, setPendingRemovedIds] = useState<Set<string>>(new Set());
  const { activeToast, scheduleAction, undo } = useUndoableAction<Vendor>();

  const [tab, setTab] = useState<'all' | VendorStatus>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Omit<Vendor, 'id'>>({
    name: '',
    service: '',
    category: '',
    criticality: 'medium',
    status: 'active',
    contact: '',
    dpaSigned: false,
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(vendors));
    } catch {
      /* storage may be unavailable */
    }
  }, [vendors]);

  const activeVendors = useMemo(
    () => vendors.filter((v) => !pendingRemovedIds.has(v.id)),
    [vendors, pendingRemovedIds],
  );

  const counts = useMemo(
    () => ({
      all: activeVendors.length,
      active: activeVendors.filter((v) => v.status === 'active').length,
      under_review: activeVendors.filter((v) => v.status === 'under_review').length,
      offboarded: activeVendors.filter((v) => v.status === 'offboarded').length,
    }),
    [activeVendors],
  );

  const visible = useMemo(() => {
    let list = activeVendors;
    if (tab !== 'all') list = list.filter((v) => v.status === tab);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((v) => `${v.name} ${v.service} ${v.category}`.toLowerCase().includes(needle));
    }
    return list;
  }, [activeVendors, tab, q]);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setVendors((prev) => [{ ...form, id: crypto.randomUUID?.() ?? String(Date.now()) }, ...prev]);
    setForm({ name: '', service: '', category: '', criticality: 'medium', status: 'active', contact: '', dpaSigned: false });
    setOpen(false);
  };

  const handleRemove = (v: Vendor, index: number) => {
    setPendingRemovedIds((prev) => new Set(prev).add(v.id));
    scheduleAction({
      id: v.id,
      item: v,
      index,
      label: `Removed "${v.name}"`,
      windowMs: 6000,
      onCommit: (removed) => {
        setVendors((prev) => prev.filter((item) => item.id !== removed.id));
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
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">Vendors</h1>
          <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
            {counts.all} third parties · {counts.under_review} under review
          </p>
        </div>
        <ExpandingActionButton
          icon={<Plus size={15} stroke="currentColor" />}
          label="Add vendor"
          primary
          onClick={() => setOpen(true)}
        />
      </div>

      <TabIndicator<'all' | VendorStatus>
        tabs={[
          { id: 'all', label: 'All', badge: counts.all },
          { id: 'active', label: 'Active', badge: counts.active },
          { id: 'under_review', label: 'Under review', badge: counts.under_review },
          { id: 'offboarded', label: 'Offboarded', badge: counts.offboarded },
        ]}
        active={tab}
        onChange={setTab}
        ariaLabel="Filter vendors"
      />

      <div className="relative max-w-sm">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search vendors…"
          className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus-ring"
        />
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<Building2 size={22} stroke="currentColor" />}
          title={activeVendors.length === 0 ? 'No vendors tracked yet' : 'No vendors match this view'}
          message={
            activeVendors.length === 0
              ? 'Track third parties, their criticality and data-processing agreements.'
              : 'Try a different tab or clear the search.'
          }
          action={
            activeVendors.length === 0 ? (
              <Button size="sm" onClick={() => setOpen(true)}>
                Add vendor
              </Button>
            ) : undefined
          }
        />
      ) : (
        <SortableList
          items={visible}
          keyExtractor={(v) => v.id}
          className="space-y-2.5"
          renderItem={(v, index) => (
            <ExpandableCard
              accessibilityLabel={`Inspect vendor ${v.name}`}
              header={
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-subtle text-navy">
                      <Building2 size={17} strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-navy">{v.name}</div>
                      <div className="truncate text-xs text-ink-muted">{v.category || 'Uncategorised'}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge label={v.criticality} tone={critTone(v.criticality) as any} />
                    <Badge label={v.status.replace('_', ' ')} tone={statusTone(v.status) as any} />
                    <Badge
                      label={v.dpaSigned ? 'DPA signed' : 'DPA missing'}
                      tone={v.dpaSigned ? 'success' : 'critical'}
                    />
                  </div>
                </div>
              }
            >
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <div className="font-semibold text-ink-muted">Service provided</div>
                    <div className="mt-0.5 text-ink-secondary">{v.service || 'No service description'}</div>
                  </div>
                  <div>
                    <div className="font-semibold text-ink-muted">Security / Privacy contact</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-ink-secondary">
                      {v.dpaSigned ? (
                        <ShieldCheck size={13} className="text-emerald" />
                      ) : (
                        <ShieldAlert size={13} className="text-crimson" />
                      )}
                      <span>{v.contact || 'No contact on file'}</span>
                    </div>
                  </div>
                </div>
                <div className="flex justify-end border-t border-line pt-2.5">
                  <Button size="sm" variant="danger" onClick={() => handleRemove(v, index)}>
                    <Trash2 size={13} stroke="currentColor" /> Remove
                  </Button>
                </div>
              </div>
            </ExpandableCard>
          )}
        />
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add vendor">
        <form onSubmit={add} className="space-y-4">
          <Input
            label="Vendor name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Supabase"
          />
          <Input
            label="Service provided"
            value={form.service}
            onChange={(e) => setForm({ ...form, service: e.target.value })}
            placeholder="e.g. Database & authentication"
          />
          <Input
            label="Category"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            placeholder="e.g. Cloud infrastructure"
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
            onChange={(e) => setForm({ ...form, status: e.target.value as VendorStatus })}
          >
            <option value="active">Active</option>
            <option value="under_review">Under review</option>
            <option value="offboarded">Offboarded</option>
          </Select>
          <Input
            label="Contact"
            value={form.contact}
            onChange={(e) => setForm({ ...form, contact: e.target.value })}
            placeholder="security@vendor.com"
          />
          <label className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
            <input
              type="checkbox"
              checked={form.dpaSigned}
              onChange={(e) => setForm({ ...form, dpaSigned: e.target.checked })}
              className="h-4 w-4 rounded border-line text-navy focus-ring"
            />
            Data-processing agreement signed
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save vendor
            </Button>
          </div>
        </form>
      </Modal>

      <UndoToast entry={activeToast} onUndo={handleUndo} />
    </div>
  );
}
