import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { useCurrentOrg } from '@/hooks/useOrg';
import { bulkAssignOwner, fetchMembers, type ControlRow } from '@/services/api';
import { logActivity } from '@/lib/format';

/** Assign one owner to many controls at once. Unowned controls are preselected. */
export function BulkOwnerModal({ open, onClose, controls, frameworkName }: {
  open: boolean; onClose: () => void; controls: ControlRow[]; frameworkName: string;
}) {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const queryClient = useQueryClient();
  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => fetchMembers(orgId), enabled: !!orgId && open });
  const eligible = useMemo(() => controls.filter((c) => c.assessmentId && c.readiness !== 'not_applicable'), [controls]);
  const [owner, setOwner] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) {
      setPicked(new Set(eligible.filter((c) => !c.ownerId).map((c) => c.assessmentId!)));
      setOwner('');
    }
  }, [open, eligible]);

  const assign = useMutation({
    mutationFn: async () => {
      if (!owner) throw new Error('Choose who will own these controls.');
      const ids = [...picked];
      const n = await bulkAssignOwner(ids, owner);
      await logActivity(orgId, 'control_owner_bulk_assigned', 'framework', null, { framework: frameworkName, owner_id: owner, controls: n });
      return n;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['controls', orgId] });
      queryClient.invalidateQueries({ queryKey: ['myWork'] });
      onClose();
    },
  });

  const toggle = (id: string) => setPicked((p) => {
    const n = new Set(p);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const unowned = eligible.filter((c) => !c.ownerId).length;

  return (
    <Modal open={open} onClose={onClose} title="Assign control owners" wide>
      <div className="space-y-3">
        <p className="text-xs text-ink-secondary">
          The owner keeps the control working, uploads its evidence and records its periodic review. {unowned} of {eligible.length} applicable
          controls have no owner.
        </p>
        <Select label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">Choose a person…</option>
          {(members.data ?? []).filter((m: any) => m.status === 'active').map((m: any) => (
            <option key={m.user_id} value={m.user_id}>{m.profile?.full_name || m.profile?.email} ({String(m.role).replace('_', ' ')})</option>
          ))}
        </Select>
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-navy">{picked.size} selected</span>
          <span className="flex gap-3">
            <button type="button" className="text-accent hover:underline" onClick={() => setPicked(new Set(eligible.filter((c) => !c.ownerId).map((c) => c.assessmentId!)))}>Unowned only</button>
            <button type="button" className="text-accent hover:underline" onClick={() => setPicked(new Set(eligible.map((c) => c.assessmentId!)))}>All</button>
            <button type="button" className="text-accent hover:underline" onClick={() => setPicked(new Set())}>None</button>
          </span>
        </div>
        <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line thin-scroll">
          {eligible.map((c) => (
            <li key={c.assessmentId}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-xs hover:bg-surface-subtle/50">
                <input type="checkbox" checked={picked.has(c.assessmentId!)} onChange={() => toggle(c.assessmentId!)} />
                <span className="w-24 shrink-0 font-mono font-semibold text-navy">{c.controlCode}</span>
                <span className="min-w-0 flex-1 truncate text-ink">{c.title}</span>
                <span className="shrink-0 text-ink-muted">{c.ownerName ?? 'Unowned'}</span>
              </label>
            </li>
          ))}
        </ul>
        {assign.isError && <p className="text-xs text-crimson">{(assign.error as Error).message}</p>}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button size="sm" loading={assign.isPending} disabled={!owner || picked.size === 0} onClick={() => assign.mutate()}>
            Assign {picked.size} control{picked.size === 1 ? '' : 's'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
