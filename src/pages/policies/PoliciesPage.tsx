import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpenCheck, Building, ChevronRight } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/States';
import { useCurrentOrg } from '@/hooks/useOrg';
import { PROFILE_FIELDS, validateAnswers, withDefaults, type Answers } from '@/lib/policies/engine';
import { POLICY_TEMPLATES } from '@/lib/policies/templates';
import { fetchPolicies, fetchPolicyProfile, policyState, savePolicyProfile, type PolicyState } from '@/services/policies';
import { fmtDate } from '@/lib/format';

export function stateBadge(s: PolicyState): { label: string; tone: 'success' | 'warning' | 'critical' | 'info' | 'neutral' } {
  switch (s.kind) {
    case 'not_started': return { label: 'Not started', tone: 'neutral' };
    case 'draft': return { label: s.approvedVersion ? `v${s.approvedVersion} approved · revision draft` : 'Draft', tone: 'info' };
    case 'changes_requested': return { label: 'Changes requested', tone: 'warning' };
    case 'awaiting_approval': return { label: 'Awaiting approval', tone: 'warning' };
    case 'approved': return s.reviewOverdue ? { label: `v${s.version} · review overdue`, tone: 'critical' } : { label: `Approved v${s.version}`, tone: 'success' };
  }
}

export function PoliciesPage() {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const [profileOpen, setProfileOpen] = useState(false);

  const policies = useQuery({ queryKey: ['policies', orgId], queryFn: () => fetchPolicies(orgId), enabled: !!orgId });
  const profile = useQuery({ queryKey: ['policyProfile', orgId], queryFn: () => fetchPolicyProfile(orgId), enabled: !!orgId });

  const byKey = useMemo(() => new Map((policies.data ?? []).map((p) => [p.template_key, p])), [policies.data]);
  const states = POLICY_TEMPLATES.map((t) => policyState(byKey.get(t.key)));
  const approved = states.filter((s) => s.kind === 'approved').length;
  const filled = PROFILE_FIELDS.filter((f) => f.type !== 'boolean' && String(withDefaults(profile.data?.answers ?? {})[f.key] ?? '').trim()).length;
  const fillable = PROFILE_FIELDS.filter((f) => f.type !== 'boolean').length;
  const schemaError = (policies.error ?? profile.error) as Error | null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">
            <BookOpenCheck size={24} /> Policies
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
            Ready-to-adopt policies for SOC 2, the DPDP Act and the CERT-In Directions. Fill in your company details once, adapt the
            text, and send it for approval — an approved policy becomes evidence on the controls it covers.
          </p>
        </div>
        <Button variant="secondary" onClick={() => setProfileOpen(true)}><Building size={15} /> Company details</Button>
      </div>

      {schemaError ? (
        <Card><CardBody className="py-10 text-center text-sm text-crimson">{schemaError.message}</CardBody></Card>
      ) : policies.isLoading || profile.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Approved policies</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-navy">{approved} / {POLICY_TEMPLATES.length}</p>
            </Card>
            <Card className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Awaiting approval</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-navy">{states.filter((s) => s.kind === 'awaiting_approval').length}</p>
            </Card>
            <Card className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Company details</p>
              <p className={`mt-1 font-mono text-2xl font-semibold ${filled < fillable ? 'text-amber' : 'text-navy'}`}>{filled} / {fillable}</p>
            </Card>
          </div>

          {filled < fillable && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <span>Fill in your company details first — templates use them, and gaps show as [[placeholders]] that must be completed before approval.</span>
              <Button size="sm" variant="secondary" onClick={() => setProfileOpen(true)}>Company details</Button>
            </div>
          )}

          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {POLICY_TEMPLATES.map((t, i) => {
                const s = states[i];
                const b = stateBadge(s);
                const p = byKey.get(t.key);
                return (
                  <li key={t.key}>
                    <Link to={`/policies/${t.key}`} className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-surface-subtle/40 md:flex-row md:items-center md:gap-4">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-navy">{t.title}</span>
                        <span className="block text-xs text-ink-secondary">{t.summary}</span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {t.frameworks.map((f) => <Badge key={f} label={f} tone="neutral" />)}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-start gap-1 md:items-end">
                        <Badge label={b.label} tone={b.tone} />
                        {s.kind === 'approved' && p?.review_due && <span className="text-[11px] text-ink-muted">Review due {fmtDate(p.review_due)}</span>}
                      </span>
                      <ChevronRight size={15} className="hidden text-ink-muted md:block" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
          <p className="text-[11px] text-ink-muted">
            Templates are a starting point written for Indian SaaS companies. Adapt them to how you actually work, and have your
            legal adviser review them — a policy only helps in an audit if you follow it.
          </p>
        </>
      )}

      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} initial={profile.data?.answers ?? {}} />
    </div>
  );
}

function ProfileModal({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: Answers }) {
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const queryClient = useQueryClient();
  const [a, setA] = useState<Answers>({});
  useEffect(() => {
    if (open) setA(withDefaults({ company_name: (orgCtx?.org as any)?.name, ...initial }));
  }, [open, initial, orgCtx?.org]);

  const save = useMutation({
    mutationFn: async () => {
      const errors = validateAnswers(a);
      if (errors.length) throw new Error(errors.join(' '));
      await savePolicyProfile(orgId, orgCtx?.userId ?? '', a);
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['policyProfile', orgId] }); onClose(); },
  });

  const groups = [...new Set(PROFILE_FIELDS.map((f) => f.group))];
  return (
    <Modal open={open} onClose={onClose} title="Company details for policies" wide>
      <div className="space-y-5">
        <p className="text-xs text-ink-secondary">Used to fill every template. Changing them later doesn’t alter approved policies — regenerate a draft to pick them up.</p>
        {groups.map((g) => (
          <section key={g} className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-navy">{g}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {PROFILE_FIELDS.filter((f) => f.group === g).map((f) => {
                const v = a[f.key];
                if (f.type === 'boolean') {
                  return (
                    <label key={f.key} className="flex items-start gap-2 text-sm text-navy sm:col-span-2">
                      <input type="checkbox" className="mt-1" checked={v === true} onChange={(e) => setA({ ...a, [f.key]: e.target.checked })} />
                      <span>{f.label}{f.help && <span className="block text-[11px] text-ink-muted">{f.help}</span>}</span>
                    </label>
                  );
                }
                if (f.type === 'textarea') {
                  return (
                    <div key={f.key} className="sm:col-span-2">
                      <Textarea label={f.label} rows={2} value={String(v ?? '')} placeholder={f.placeholder} onChange={(e) => setA({ ...a, [f.key]: e.target.value })} />
                      {f.help && <p className="mt-1 text-[11px] text-ink-muted">{f.help}</p>}
                    </div>
                  );
                }
                return (
                  <Input key={f.key} label={f.label} type={f.type === 'number' ? 'number' : f.type === 'email' ? 'email' : 'text'}
                    min={f.min} max={f.max} value={String(v ?? '')} placeholder={f.placeholder} hint={f.help}
                    onChange={(e) => setA({ ...a, [f.key]: f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value })} />
                );
              })}
            </div>
          </section>
        ))}
        {save.isError && <p className="text-xs text-crimson">{(save.error as Error).message}</p>}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>Save details</Button>
        </div>
      </div>
    </Modal>
  );
}
