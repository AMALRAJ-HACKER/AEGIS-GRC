import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Printer, Download, RotateCcw, Send, CheckCircle2, Undo2, FilePlus2, Eye, Pencil } from 'lucide-react';
import { Card, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { ConfirmModal, Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/States';
import { useCurrentOrg } from '@/hooks/useOrg';
import { missingPlaceholders, renderTemplate } from '@/lib/policies/engine';
import { POLICY_CSS, markdownToHtml } from '@/lib/policies/markdown';
import { templateByKey } from '@/lib/policies/templates';
import { downloadText } from '@/lib/frameworkImport';
import { fmtDate } from '@/lib/format';
import { fetchMembers } from '@/services/api';
import {
  approveVersion, createPolicyFromTemplate, fetchPolicy, fetchPolicyProfile, policyState, rejectVersion, saveDraft,
  startRevision, submitVersion, withdrawVersion, type Policy, type PolicyVersion,
} from '@/services/policies';
import { stateBadge } from './PoliciesPage';

const APPROVER_ROLES = new Set(['super_admin', 'org_admin', 'grc_analyst', 'management']);

function PolicyPreview({ content }: { content: string }) {
  const html = useMemo(() => markdownToHtml(content), [content]);
  return (
    <>
      <style>{POLICY_CSS}</style>
      {/* markdownToHtml escapes all input; no raw HTML passes through. */}
      <div className="policy-doc" dangerouslySetInnerHTML={{ __html: html }} />
    </>
  );
}

function printPolicy(title: string, v: PolicyVersion, approverName: string | null, orgName: string) {
  const footer = v.status === 'approved' || v.status === 'superseded'
    ? `<p class="meta">Version ${v.version} · approved by ${approverName ?? 'an approver'} on ${fmtDate(v.approved_at!)}${v.self_approved ? ' (self-approved)' : ''}${v.status === 'superseded' ? ' · <b>superseded</b>' : ''}<br>SHA-256 of the approved text: <code>${v.content_sha256}</code></p>`
    : `<p class="meta"><b>DRAFT — version ${v.version}, not approved.</b></p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title.replace(/</g, '')} v${v.version}</title>
<style>${POLICY_CSS} body{max-width:820px;margin:0 auto;padding:32px} .meta{margin-top:32px;border-top:1px solid #e2e8f0;padding-top:10px;font-size:11px;color:#475569}
.bar{position:sticky;top:0;background:#fff;padding:8px 0;border-bottom:1px solid #e2e8f0;margin-bottom:16px} .bar button{font:inherit;padding:6px 12px;border-radius:6px;border:0;background:#0f172a;color:#fff;cursor:pointer}
@media print{.bar{display:none} body{padding:0}}</style></head>
<body><div class="bar"><button onclick="window.print()">Save as PDF / Print</button></div>
<p style="font-size:11px;color:#475569">${orgName.replace(/</g, '')}</p>
<div class="policy-doc"><h1>${title.replace(/</g, '')}</h1>${markdownToHtml(v.content)}</div>${footer}</body></html>`;
  const w = window.open('', '_blank');
  if (!w) { downloadText(`${title}-v${v.version}.html`, html, 'text/html'); return; }
  try { w.opener = null; } catch { /* ignore */ }
  w.document.write(html);
  w.document.close();
}

export function PolicyDetailPage() {
  const { templateKey = '' } = useParams();
  const template = templateByKey(templateKey);
  const { data: orgCtx } = useCurrentOrg();
  const orgId = orgCtx?.orgId ?? '';
  const userId = orgCtx?.userId ?? '';
  const role = orgCtx?.role ?? 'staff';
  const orgName = (orgCtx?.org as any)?.name ?? '';
  const queryClient = useQueryClient();

  const policyQ = useQuery({ queryKey: ['policy', orgId, templateKey], queryFn: () => fetchPolicy(orgId, templateKey), enabled: !!orgId && !!template });
  const profileQ = useQuery({ queryKey: ['policyProfile', orgId], queryFn: () => fetchPolicyProfile(orgId), enabled: !!orgId });
  const membersQ = useQuery({ queryKey: ['members', orgId], queryFn: () => fetchMembers(orgId), enabled: !!orgId });
  const nameOf = (id?: string | null) => {
    const m = (membersQ.data ?? []).find((x: any) => x.user_id === id) as any;
    return m ? (m.profile?.full_name || m.profile?.email) : null;
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['policy', orgId, templateKey] });
    queryClient.invalidateQueries({ queryKey: ['policies', orgId] });
  };

  const policy = policyQ.data ?? null;
  const latest = policy?.versions?.[0] ?? null;
  const approved = policy?.versions?.find((v) => v.status === 'approved') ?? null;

  const [content, setContent] = useState('');
  const [summary, setSummary] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [decision, setDecision] = useState<null | 'approve' | 'reject'>(null);
  const [note, setNote] = useState('');
  const [viewVersion, setViewVersion] = useState<PolicyVersion | null>(null);

  useEffect(() => {
    if (latest) { setContent(latest.content); setSummary(latest.change_summary ?? ''); }
  }, [latest?.id, latest?.updated_at]);

  const create = useMutation({ mutationFn: () => createPolicyFromTemplate(orgId, template!, profileQ.data?.answers ?? {}), onSuccess: refresh });
  const save = useMutation({ mutationFn: () => saveDraft(latest!.id, { content, change_summary: summary.trim() || null }), onSuccess: refresh });
  const regen = useMutation({
    mutationFn: () => saveDraft(latest!.id, { content: renderTemplate(template!.body, profileQ.data?.answers ?? {}), answers: profileQ.data?.answers ?? {} }),
    onSuccess: () => { setConfirmRegen(false); refresh(); },
  });
  const submit = useMutation({
    mutationFn: async () => {
      if (content !== latest!.content || summary !== (latest!.change_summary ?? '')) await saveDraft(latest!.id, { content, change_summary: summary.trim() || null });
      await submitVersion(latest!.id);
    },
    onSuccess: refresh,
  });
  const withdraw = useMutation({ mutationFn: () => withdrawVersion(latest!.id), onSuccess: refresh });
  const revise = useMutation({ mutationFn: () => startRevision(policy!, approved ?? latest!), onSuccess: refresh });
  const decide = useMutation({
    mutationFn: () => decision === 'approve' ? approveVersion(orgId, policy!, latest!, note) : rejectVersion(latest!.id, note),
    onSuccess: () => {
      setDecision(null);
      setNote('');
      refresh();
      queryClient.invalidateQueries({ queryKey: ['evidence', orgId] });
      queryClient.invalidateQueries({ queryKey: ['controls', orgId] });
      queryClient.invalidateQueries({ queryKey: ['frameworkStats', orgId] });
    },
  });

  if (!template) return <Card><CardBody className="py-10 text-center text-sm text-ink-secondary">Unknown policy.</CardBody></Card>;
  if (policyQ.isLoading || profileQ.isLoading) return <Skeleton className="h-96 w-full" />;
  if (policyQ.isError) return <Card><CardBody className="py-10 text-center text-sm text-crimson">{(policyQ.error as Error).message}</CardBody></Card>;

  const state = policyState(policy);
  const badge = stateBadge(state);
  const editable = latest && (latest.status === 'draft' || latest.status === 'rejected');
  const missing = missingPlaceholders(editable ? content : latest?.content ?? '');
  const otherApprovers = (membersQ.data ?? []).filter((m: any) => m.user_id !== userId && m.status === 'active' && APPROVER_ROLES.has(m.role)).length;
  const isAuthor = latest?.authored_by === userId;
  const canDecide = latest?.status === 'submitted' && APPROVER_ROLES.has(role) && (!isAuthor || otherApprovers === 0);
  const anyMutation = [save, regen, submit, withdraw, revise, create].find((m) => m.isError);

  return (
    <div className="space-y-5">
      <Link to="/policies" className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-navy">
        <ArrowLeft size={14} /> Policies
      </Link>

      <div className="flex flex-col gap-3 border-b border-line pb-5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy">{template.title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">{template.summary}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge label={badge.label} tone={badge.tone} />
            {template.frameworks.map((f) => <Badge key={f} label={f} tone="neutral" />)}
            {policy?.review_due && state.kind !== 'not_started' && <span className="text-[11px] text-ink-muted">Review due {fmtDate(policy.review_due)}</span>}
          </div>
        </div>
        {latest && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => printPolicy(template.title, approved && !editable && latest.status !== 'submitted' ? approved : latest, nameOf((approved ?? latest).approved_by), orgName)}>
              <Printer size={14} /> Print / PDF
            </Button>
            <Button size="sm" variant="secondary" onClick={() => downloadText(`${template.key}-v${latest.version}.md`, editable ? content : latest.content, 'text/markdown')}>
              <Download size={14} /> .md
            </Button>
          </div>
        )}
      </div>

      {anyMutation && <div className="rounded-lg border border-crimson/30 bg-crimson-light px-4 py-3 text-sm text-crimson">{(anyMutation.error as Error).message}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {!policy ? (
            <Card>
              <CardBody className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-ink-secondary">Preview filled with your company details. Create a draft to edit it.</p>
                  <Button loading={create.isPending} onClick={() => create.mutate()}><FilePlus2 size={15} /> Create draft</Button>
                </div>
                {missingPlaceholders(renderTemplate(template.body, profileQ.data?.answers ?? {})).length > 0 && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Highlighted [[placeholders]] come from missing company details. Fill them in on the Policies page, or edit them in the draft.
                  </p>
                )}
                <div className="max-h-[70vh] overflow-y-auto rounded-lg border border-line p-5 thin-scroll">
                  <PolicyPreview content={renderTemplate(template.body, profileQ.data?.answers ?? {})} />
                </div>
              </CardBody>
            </Card>
          ) : latest && (
            <Card>
              <CardBody className="space-y-4">
                {latest.status === 'rejected' && latest.review_note && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <b>Changes requested:</b> {latest.review_note}
                  </div>
                )}
                {latest.status === 'submitted' && (
                  <div className="rounded-lg border border-accent/25 bg-accent-light px-3 py-2 text-xs text-accent-dark">
                    Version {latest.version} was submitted {latest.submitted_at ? fmtDate(latest.submitted_at) : ''} by {nameOf(latest.authored_by) ?? 'its author'} and is waiting for approval
                    {isAuthor && otherApprovers > 0 ? ' by someone else.' : '.'}
                  </div>
                )}

                {editable ? (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-navy">Version {latest.version} — draft</span>
                      <div className="flex gap-1 rounded-lg border border-line p-0.5">
                        <button type="button" onClick={() => setMode('edit')} className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${mode === 'edit' ? 'bg-navy text-white' : 'text-ink-secondary'}`}><Pencil size={12} /> Edit</button>
                        <button type="button" onClick={() => setMode('preview')} className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${mode === 'preview' ? 'bg-navy text-white' : 'text-ink-secondary'}`}><Eye size={12} /> Preview</button>
                      </div>
                    </div>
                    {mode === 'edit' ? (
                      <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={24} className="font-mono text-xs leading-relaxed" aria-label="Policy text (Markdown)" />
                    ) : (
                      <div className="max-h-[70vh] overflow-y-auto rounded-lg border border-line p-5 thin-scroll"><PolicyPreview content={content} /></div>
                    )}
                    <Input label="What changed (shown in the version history)" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="e.g. Added our on-call rota and the CERT-In contact phone" />
                    {missing.length > 0 && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        Fill in before submitting: {missing.map((m) => `[[${m}]]`).join(', ')}
                      </p>
                    )}
                    <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-3">
                      <Button size="sm" variant="ghost" onClick={() => setConfirmRegen(true)}><RotateCcw size={14} /> Regenerate from template</Button>
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" loading={save.isPending} disabled={content === latest.content && summary === (latest.change_summary ?? '')} onClick={() => save.mutate()}>Save draft</Button>
                        <Button size="sm" loading={submit.isPending} disabled={missing.length > 0 || content.trim().length < 50} onClick={() => submit.mutate()}><Send size={14} /> Submit for approval</Button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="max-h-[75vh] overflow-y-auto rounded-lg border border-line p-5 thin-scroll"><PolicyPreview content={latest.content} /></div>
                    <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
                      {latest.status === 'submitted' && (isAuthor || APPROVER_ROLES.has(role)) && (
                        <Button size="sm" variant="secondary" loading={withdraw.isPending} onClick={() => withdraw.mutate()}><Undo2 size={14} /> Withdraw to edit</Button>
                      )}
                      {canDecide && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => setDecision('reject')}>Send back</Button>
                          <Button size="sm" onClick={() => setDecision('approve')}><CheckCircle2 size={14} /> Approve</Button>
                        </>
                      )}
                      {latest.status === 'approved' && (
                        <Button size="sm" variant="secondary" loading={revise.isPending} onClick={() => revise.mutate()}><FilePlus2 size={14} /> Start revision</Button>
                      )}
                    </div>
                  </>
                )}
              </CardBody>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardBody className="space-y-3">
              <h2 className="text-sm font-semibold text-navy">Controls</h2>
              <div>
                <p className="text-[11px] font-semibold uppercase text-ink-muted">Evidence for (linked when approved)</p>
                <div className="mt-1 flex flex-wrap gap-1">{template.satisfies.map((c) => <span key={c} className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-navy">{c}</span>)}</div>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-ink-muted">Also supports</p>
                <div className="mt-1 flex flex-wrap gap-1">{template.supports.map((c) => <span key={c} className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary">{c}</span>)}</div>
                <p className="mt-1 text-[11px] text-ink-muted">For these, auditors also expect records that the policy is followed.</p>
              </div>
            </CardBody>
          </Card>

          {policy && (
            <Card>
              <CardBody>
                <h2 className="mb-3 text-sm font-semibold text-navy">Versions</h2>
                <ul className="space-y-2.5">
                  {(policy.versions ?? []).map((v) => (
                    <li key={v.id} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <button type="button" className="font-semibold text-navy hover:underline" onClick={() => setViewVersion(v)}>Version {v.version}</button>
                        <Badge label={v.status} tone={v.status === 'approved' ? 'success' : v.status === 'rejected' ? 'warning' : v.status === 'submitted' ? 'info' : 'neutral'} />
                      </div>
                      <p className="text-ink-muted">
                        {v.approved_at ? `Approved ${fmtDate(v.approved_at)} by ${nameOf(v.approved_by) ?? 'an approver'}${v.self_approved ? ' (self-approved)' : ''}` : `Written by ${nameOf(v.authored_by) ?? 'a member'} · ${fmtDate(v.updated_at)}`}
                      </p>
                      {v.change_summary && <p className="text-ink-secondary">{v.change_summary}</p>}
                      {v.content_sha256 && (v.status === 'approved' || v.status === 'superseded') && <p className="font-mono text-[10px] text-ink-muted">sha256 {v.content_sha256.slice(0, 16)}…</p>}
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmRegen}
        onClose={() => setConfirmRegen(false)}
        onConfirm={() => regen.mutate()}
        title="Regenerate from template?"
        message="This replaces the draft text with the template filled with your current company details. Your edits to this draft will be lost."
        confirmLabel="Regenerate"
      />

      <Modal open={!!decision} onClose={() => setDecision(null)} title={decision === 'approve' ? `Approve ${template.title} v${latest?.version}` : 'Send back for changes'}>
        <div className="space-y-3">
          {decision === 'approve' ? (
            <p className="text-xs text-ink-secondary">
              Approving publishes this version as the policy in force, supersedes any earlier version, and links it as evidence to
              {` ${template.satisfies.join(', ')}`}. The approved text is fingerprinted and can’t be changed afterwards.
              {isAuthor ? ' You wrote this version and nobody else here can approve, so it will be marked self-approved.' : ''}
            </p>
          ) : (
            <p className="text-xs text-ink-secondary">Tell the author what needs to change.</p>
          )}
          <Textarea label={decision === 'approve' ? 'Note (optional)' : 'What needs to change *'} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          {decide.isError && <p className="text-xs text-crimson">{(decide.error as Error).message}</p>}
          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <Button size="sm" variant="secondary" onClick={() => setDecision(null)}>Cancel</Button>
            <Button size="sm" loading={decide.isPending} disabled={decision === 'reject' && note.trim().length < 5} onClick={() => decide.mutate()}>
              {decision === 'approve' ? 'Approve and publish' : 'Send back'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!viewVersion} onClose={() => setViewVersion(null)} title={`${template.title} — version ${viewVersion?.version ?? ''}`} wide>
        {viewVersion && <div className="max-h-[70vh] overflow-y-auto thin-scroll"><PolicyPreview content={viewVersion.content} /></div>}
      </Modal>
    </div>
  );
}

export type { Policy };
