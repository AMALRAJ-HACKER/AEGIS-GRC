import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Send, Plus, Play, Link2, Plug, CheckCircle2, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchMembers, createInvitation, updateOrg, updateProfile, fetchInvitations } from '@/services/api';
import { canEditOrg, canManageTeam, ROLE_OPTIONS } from '@/lib/permissions';
import { logActivity, roleLabel } from '@/lib/format';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/States';
import { Tabs } from '@/components/ui/Tabs';
import { Avatar } from '@/components/ui/Avatar';
import {
  fetchIntegrations,
  fetchConnections,
  createConnection,
  fetchCheckResultsForOrg,
  runComplianceCheckScan,
  submitAwsSnapshotForReview,
  type ConnectorTarget,
} from '@/services/integrations';
import { SAMPLE_AWS_PASS_SNAPSHOT, type StoredCheckResult } from '@/services/checkEngine';

const EASY_SETUP_SOURCES = new Set(['domain', 'github_security']);

type Tab = 'general' | 'team' | 'notifications' | 'integrations';

const copyToClipboard = async (text: string) => {
  try {
    if (navigator.clipboard && (window as any).isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
};

export function SettingsPage() {
  const { orgId, role, org, profile, userId } = useCurrentOrg().data ?? { orgId: '', role: 'staff', org: null, profile: null, userId: '' };
  const [tab, setTab] = useState<Tab>('general');
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => fetchMembers(orgId), enabled: !!orgId });
  const invites = useQuery({ queryKey: ['invitations', orgId], queryFn: () => fetchInvitations(orgId), enabled: !!orgId && canManageTeam(role) });

  const [orgForm, setOrgForm] = useState({ name: org?.name ?? '', industry: org?.industry ?? '', country: org?.country ?? '', timezone: org?.timezone ?? '' });
  const [prefs, setPrefs] = useState((profile?.notification_prefs as any) ?? {});
  const [invite, setInvite] = useState({ email: '', role: 'staff' });
  const [copied, setCopied] = useState(false);
  const [lastToken, setLastToken] = useState<string | null>(null);

  // Live Compliance Check Engine / Integrations (matches mobile aegis-grc-opencode)
  const integrations = useQuery({ queryKey: ['integrations'], queryFn: fetchIntegrations });
  const connections = useQuery({
    queryKey: ['int-conns', orgId],
    queryFn: () => fetchConnections(orgId),
    enabled: !!orgId && tab === 'integrations',
  });
  const checkResults = useQuery({
    queryKey: ['checkResults', orgId],
    queryFn: () => fetchCheckResultsForOrg(orgId),
    enabled: !!orgId && tab === 'integrations',
  });

  const [showConnect, setShowConnect] = useState(false);
  const [selectedSource, setSelectedSource] = useState<string>('');
  const [ghOwner, setGhOwner] = useState('');
  const [ghRepo, setGhRepo] = useState('');
  const [ghOrg, setGhOrg] = useState('');
  const [ghToken, setGhToken] = useState('');
  const [awsSnapshotText, setAwsSnapshotText] = useState(() => JSON.stringify(SAMPLE_AWS_PASS_SNAPSHOT, null, 2));
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null);
  const [runningTargetId, setRunningTargetId] = useState<string | null>(null);

  const openConnectModal = (source?: string) => {
    // Easy-setup sources have their own page with domain/repo scanning and Fix-with-PR.
    if (source && EASY_SETUP_SOURCES.has(source)) {
      navigate('/checks');
      return;
    }
    const defaultSource = source ?? integrations.data?.[0]?.id ?? '';
    setSelectedSource(defaultSource);
    setScanError(null);
    setShowConnect(true);
  };

  const updateOrgMut = useMutation({
    mutationFn: () => updateOrg(orgId, orgForm),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['currentOrg'] }); logActivity(orgId, 'org_updated', 'org', orgId); },
  });
  const updatePrefs = useMutation({
    mutationFn: () => updateProfile(userId, { notification_prefs: prefs }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['currentOrg'] }),
  });
  const inviteMut = useMutation({
    mutationFn: () => createInvitation(orgId, invite.email, invite.role, userId),
    onSuccess: async (d: any) => {
      queryClient.invalidateQueries({ queryKey: ['invitations', orgId] });
      setInvite({ email: '', role: 'staff' });
      if (d?.token) {
        setLastToken(d.token);
        await copyToClipboard(d.token);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    },
  });

  const connectAndScan = useMutation({
    mutationFn: async () => {
      setScanError(null);
      setScanNotice(null);
      if (!selectedSource) throw new Error('Select an integration.');
      if (selectedSource === 'github') {
        if (!ghOwner.trim() || !ghRepo.trim()) {
          throw new Error('GitHub owner and repository are required.');
        }
        return createConnection(orgId, userId, {
          source: 'github',
          github: {
            owner: ghOwner.trim(),
            repo: ghRepo.trim(),
            org: ghOrg.trim() || ghOwner.trim(),
            token: ghToken.trim() || undefined,
          },
        });
      }
      if (selectedSource === 'aws_snapshot') {
        let parsed: unknown;
        try {
          parsed = JSON.parse(awsSnapshotText);
        } catch {
          throw new Error('Paste a valid AWS snapshot JSON object.');
        }
        // Pasted JSON is customer-supplied: it becomes manual evidence awaiting review,
        // never approved automated evidence (OpenSpec: evidence-integrity).
        return submitAwsSnapshotForReview(orgId, userId, parsed);
      }
      throw new Error(`Unsupported connector source "${selectedSource}".`);
    },
    onSuccess: (res) => {
      setGhToken(''); // Transient token discarded immediately after scan
      if ('kind' in res) {
        setScanNotice(`${res.title} saved as evidence awaiting review. It counts toward readiness once a reviewer approves it.`);
        setShowConnect(false);
        queryClient.invalidateQueries({ queryKey: ['evidence', orgId] });
        return;
      }
      const passCount = res.results.filter((x) => x.result === 'pass').length;
      const failCount = res.results.filter((x) => x.result === 'fail').length;
      const unknownCount = res.results.filter((x) => x.result === 'unknown').length;
      setScanNotice(
        `${res.evidence.source === 'github' ? 'GitHub' : 'AWS Snapshot'} scan complete for ${res.evidence.account_repo_id} — Pass: ${passCount} · Fail: ${failCount} · Unknown: ${unknownCount}`,
      );
      setShowConnect(false);
      queryClient.invalidateQueries({ queryKey: ['int-conns', orgId] });
      queryClient.invalidateQueries({ queryKey: ['checkResults', orgId] });
      queryClient.invalidateQueries({ queryKey: ['evidence', orgId] });
      queryClient.invalidateQueries({ queryKey: ['activity', orgId] });
    },
    onError: (err: any) => {
      setGhToken('');
      setScanError(err?.message ?? 'Could not run compliance check scan.');
    },
  });

  const runExistingTarget = async (target: ConnectorTarget) => {
    if (!orgId || !userId) return;
    setScanError(null);
    setScanNotice(null);
    if (EASY_SETUP_SOURCES.has(target.source)) {
      navigate('/checks');
      return;
    }
    if (target.source === 'github') {
      const [owner = '', repo = ''] = target.accountRepoId.split('/');
      if (!owner || !repo) {
        openConnectModal('github');
        return;
      }
      setRunningTargetId(target.id);
      try {
        const res = await runComplianceCheckScan({
          organizationId: orgId,
          userId,
          source: 'github',
          github: { owner, repo, org: owner },
        });
        const passCount = res.results.filter((x) => x.result === 'pass').length;
        const failCount = res.results.filter((x) => x.result === 'fail').length;
        const unknownCount = res.results.filter((x) => x.result === 'unknown').length;
        setScanNotice(
          `GitHub re-scan complete for ${target.accountRepoId} — Pass: ${passCount} · Fail: ${failCount} · Unknown: ${unknownCount}`,
        );
        queryClient.invalidateQueries({ queryKey: ['int-conns', orgId] });
        queryClient.invalidateQueries({ queryKey: ['checkResults', orgId] });
        queryClient.invalidateQueries({ queryKey: ['evidence', orgId] });
        queryClient.invalidateQueries({ queryKey: ['activity', orgId] });
      } catch (err: any) {
        setScanError(err?.message ?? 'Failed to re-run GitHub scan.');
      } finally {
        setRunningTargetId(null);
      }
      return;
    }
    openConnectModal(target.source);
  };

  const submitOrg = (e: FormEvent) => { e.preventDefault(); updateOrgMut.mutate(); };
  const submitInvite = (e: FormEvent) => { e.preventDefault(); inviteMut.mutate(); };
  const submitConnect = (e: FormEvent) => { e.preventDefault(); connectAndScan.mutate(); };

  return (
    <div className="w-full space-y-5">
      <div>
        <h1 className="font-display text-2xl font-medium tracking-tight text-navy">Organization Settings</h1>
        <p className="mt-1 text-sm text-ink-secondary">Manage workspace, team, notifications, and live compliance connectors</p>
      </div>

      <Tabs<Tab>
        tabs={[
          { id: 'general', label: 'General' },
          { id: 'team', label: 'Team' },
          { id: 'notifications', label: 'Notifications' },
          { id: 'integrations', label: 'Integrations' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'general' && (
        <form onSubmit={submitOrg}>
          <Card>
            <CardHeader title="General Settings" subtitle="Workspace details" />
            <CardBody className="space-y-4">
              <Input label="Organization Name" value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} disabled={!canEditOrg(role)} />
              <Input label="Industry" value={orgForm.industry} onChange={(e) => setOrgForm({ ...orgForm, industry: e.target.value })} disabled={!canEditOrg(role)} />
              <Input label="Country" value={orgForm.country} onChange={(e) => setOrgForm({ ...orgForm, country: e.target.value })} disabled={!canEditOrg(role)} />
              <Input label="Timezone" value={orgForm.timezone} onChange={(e) => setOrgForm({ ...orgForm, timezone: e.target.value })} placeholder="Asia/Kolkata" disabled={!canEditOrg(role)} />
              {canEditOrg(role) && (
                <div className="flex justify-end">
                  <Button type="submit" loading={updateOrgMut.isPending}>Save Changes</Button>
                </div>
              )}
            </CardBody>
          </Card>
        </form>
      )}

      {tab === 'team' && (
        <div className="space-y-4">
          {canManageTeam(role) && (
            <Card>
              <CardHeader title="Invite Member" subtitle="Send an invite by sharing the token" />
              <CardBody>
                <form onSubmit={submitInvite} className="flex flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-[200px]">
                    <Input label="Email" type="email" required value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} placeholder="teammate@company.com" />
                  </div>
                  <div className="min-w-[180px]">
                    <Select label="Role" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })}>
                      {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </Select>
                  </div>
                  <Button type="submit" loading={inviteMut.isPending}><Send size={14} /> Invite</Button>
                  {copied && <span className="text-xs font-semibold text-emerald">Token copied to clipboard</span>}
                </form>
                {lastToken && (
                  <div className="mt-4 rounded-lg border border-line bg-canvas p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-navy">Invitation Token</span>
                      <button type="button" onClick={async () => { const ok = await copyToClipboard(lastToken); if (ok) { setCopied(true); setTimeout(() => setCopied(false), 2000); } }} className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2 py-1 text-xs font-semibold text-navy hover:bg-surface-subtle/50"><Copy size={12} /> Copy</button>
                    </div>
                    <code className="block w-full overflow-x-auto rounded bg-white px-2 py-2 text-xs font-mono text-ink-secondary">{lastToken}</code>
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Team Members" subtitle={`${(members.data ?? []).length} active members`} />
            <CardBody className="divide-y divide-line">
              {(members.data ?? []).map((m: any) => (
                <div key={m.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={m.profile?.full_name} size={36} />
                    <div>
                      <div className="text-sm font-semibold text-navy">{m.profile?.full_name ?? '—'}</div>
                      <div className="text-xs text-ink-secondary">{m.profile?.email} · {roleLabel(m.role)}</div>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold uppercase text-emerald">{m.status ?? 'active'}</span>
                </div>
              ))}
            </CardBody>
          </Card>

          {canManageTeam(role) && (invites.data ?? []).length > 0 && (
            <Card>
              <CardHeader title="Pending Invitations" />
              <CardBody className="divide-y divide-line">
                {(invites.data ?? []).map((i: any) => (
                  <div key={i.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="font-semibold text-navy">{i.email}</div>
                    <div className="flex items-center gap-2 text-ink-secondary">
                      {roleLabel(i.role)} · {i.status}
                      {i.token && (
                        <button type="button" onClick={async () => { await copyToClipboard(i.token); }} className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2 py-0.5 hover:bg-surface-subtle/50"><Copy size={12} /> Copy Token</button>
                      )}
                    </div>
                  </div>
                ))}
              </CardBody>
            </Card>
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <Card>
          <CardHeader title="Notification Preferences" subtitle="In-app notification settings" />
          <CardBody className="space-y-3">
            {['task_overdue', 'evidence_expiring', 'approval_pending', 'risk_escalation', 'new_invitation'].map((k) => (
              <label key={k} className="flex items-center justify-between rounded-lg border border-line bg-white px-4 py-3">
                <span className="text-xs font-semibold capitalize text-navy">{k.replace(/_/g, ' ')}</span>
                <input type="checkbox" checked={!!prefs[k]} onChange={(e) => setPrefs((p: any) => ({ ...p, [k]: e.target.checked }))} className="h-4 w-4 rounded border-line text-accent focus-ring" />
              </label>
            ))}
            <div className="flex justify-end pt-2">
              <Button onClick={() => updatePrefs.mutate()} loading={updatePrefs.isPending}>Save Preferences</Button>
            </div>
          </CardBody>
        </Card>
      )}

      {tab === 'integrations' && (
        <div className="space-y-5">
          {scanNotice && (
            <div className="flex items-center gap-2 rounded-card border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald">
              <CheckCircle2 size={16} className="shrink-0" />
              <span>{scanNotice}</span>
            </div>
          )}

          {scanError && !showConnect && (
            <div className="flex items-center gap-2 rounded-card border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-crimson">
              <AlertCircle size={16} className="shrink-0" />
              <span>{scanError}</span>
            </div>
          )}

          <Card>
            <CardHeader
              title="Available Integrations"
              subtitle="Deterministic compliance connectors registered in Supabase (controls_checks)"
              action={
                <Button size="sm" onClick={() => openConnectModal()} disabled={!integrations.data?.length}>
                  <Plus size={14} /> New Connection
                </Button>
              }
            />
            <CardBody className="space-y-4">
              {integrations.isLoading ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ) : integrations.isError ? (
                <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-crimson">
                  Failed to load connectors from controls_checks: {(integrations.error as any)?.message ?? 'Unknown error'}
                </p>
              ) : (integrations.data ?? []).length === 0 ? (
                <p className="py-4 text-center text-xs text-ink-secondary">
                  No active checks found in controls_checks. Apply migration 0013_compliance_check_engine.sql in Supabase.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(integrations.data ?? []).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-accent-light text-accent">
                          <Link2 size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-navy">{item.name}</span>
                            <Badge label="Live" tone="success" />
                          </div>
                          <p className="truncate text-xs text-ink-muted">{item.description}</p>
                        </div>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => openConnectModal(item.id)}>
                        Connect
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {/* Upcoming connectors matching mobile */}
              <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
                {[
                  { name: 'Jira', desc: 'Sync remediation tasks with Jira issues' },
                  { name: 'Slack', desc: 'Alerts for approvals, deadlines and evidence' },
                  { name: 'ServiceNow', desc: 'Import incidents and change records' },
                ].map((upcoming) => (
                  <div
                    key={upcoming.name}
                    className="flex items-center justify-between gap-2 rounded-card border border-line bg-surface-subtle/35 px-3.5 py-3 opacity-80"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Plug size={15} className="shrink-0 text-ink-muted" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-navy">{upcoming.name}</div>
                        <div className="truncate text-[11px] text-ink-muted">{upcoming.desc}</div>
                      </div>
                    </div>
                    <Badge label="Coming soon" tone="default" />
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Connected Repositories & Accounts"
              subtitle="Targets evaluated for this organization (synced with mobile)"
            />
            <CardBody className="divide-y divide-line">
              {connections.isLoading ? (
                <div className="space-y-2 py-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : (connections.data ?? []).length === 0 ? (
                <p className="py-4 text-center text-xs text-ink-secondary">
                  No targets scanned yet. Click &ldquo;New Connection&rdquo; above to connect a GitHub repository or evaluate an AWS snapshot.
                </p>
              ) : (
                (connections.data ?? []).map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-navy">{c.accountRepoId}</span>
                        <Badge label={c.sourceName} tone="info" />
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted tabular-nums">
                        <span>Last scan: {new Date(c.lastScanAt).toLocaleString()}</span>
                        <span className="text-emerald">{c.passCount} pass</span>
                        <span className="text-crimson">{c.failCount} fail</span>
                        {c.unknownCount > 0 && <span className="text-amber">{c.unknownCount} unknown</span>}
                        {c.sha256Hash && (
                          <span className="font-mono text-[11px]">SHA-256: {c.sha256Hash.slice(0, 12)}…</span>
                        )}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={runningTargetId === c.id}
                      onClick={() => runExistingTarget(c)}
                    >
                      <Play size={13} /> {c.source === 'github' ? 'Run Now' : 'Re-evaluate'}
                    </Button>
                  </div>
                ))
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Recent Check Results"
              subtitle="Immutable deterministic check evaluations with SHA-256 evidence"
            />
            <CardBody className="divide-y divide-line">
              {checkResults.isLoading ? (
                <div className="space-y-2 py-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : (checkResults.data ?? []).length === 0 ? (
                <p className="py-4 text-center text-xs text-ink-secondary">No compliance checks recorded yet.</p>
              ) : (
                (checkResults.data ?? []).slice(0, 15).map((res: StoredCheckResult) => {
                  const isExpanded = selectedEvidenceId === res.id;
                  return (
                    <div key={res.id} className="space-y-2 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-navy">
                            <span className="font-mono">{res.control_code}</span>
                            <span aria-hidden>·</span>
                            <span>{res.check_id}</span>
                            <span className="font-mono text-[11px] font-normal text-ink-muted">v{res.rule_version}</span>
                            {res.evidence?.account_repo_id && (
                              <span className="text-[11px] font-normal text-ink-muted">
                                ({res.evidence.account_repo_id})
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-ink-secondary">{res.reason}</p>
                        </div>
                        <Badge
                          label={res.result}
                          tone={res.result === 'pass' ? 'success' : res.result === 'fail' ? 'critical' : 'warning'}
                        />
                      </div>

                      {res.evidence && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setSelectedEvidenceId(isExpanded ? null : res.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline focus-ring"
                          >
                            {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            {isExpanded ? 'Hide raw evidence' : 'View raw evidence'}
                          </button>
                          {isExpanded && (
                            <div className="mt-2 space-y-1.5 rounded-control border border-line bg-canvas p-3">
                              <p className="font-mono text-[11px] text-ink-muted break-all">
                                SHA-256: {res.evidence.sha256_hash ?? '—'}
                              </p>
                              <pre className="thin-scroll max-h-60 overflow-auto rounded bg-white p-2.5 font-mono text-[11px] text-ink">
                                {JSON.stringify(res.evidence.raw_payload ?? {}, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </CardBody>
          </Card>

          <Modal
            open={showConnect}
            onClose={() => {
              setGhToken('');
              setScanError(null);
              setShowConnect(false);
            }}
            title="New Connection"
            wide={selectedSource === 'aws_snapshot'}
          >
            <form onSubmit={submitConnect} className="space-y-4">
              <Select
                label="Integration"
                value={selectedSource}
                onChange={(e) => {
                  setSelectedSource(e.target.value);
                  setScanError(null);
                }}
              >
                <option value="">Select integration…</option>
                {(integrations.data ?? []).filter((item) => !EASY_SETUP_SOURCES.has(item.id)).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.checksCount} checks)
                  </option>
                ))}
              </Select>

              {selectedSource === 'github' && (
                <div className="space-y-3">
                  <p className="text-xs text-ink-secondary">
                    Runs deterministic read-only checks (branch protection, PR approvals, org 2FA). Any token is transient and never stored.
                  </p>
                  <Input
                    label="Owner / Org *"
                    required
                    value={ghOwner}
                    onChange={(e) => setGhOwner(e.target.value)}
                    placeholder="octocat"
                  />
                  <Input
                    label="Repository *"
                    required
                    value={ghRepo}
                    onChange={(e) => setGhRepo(e.target.value)}
                    placeholder="hello-world"
                  />
                  <Input
                    label="Organization (optional)"
                    value={ghOrg}
                    onChange={(e) => setGhOrg(e.target.value)}
                    placeholder="Defaults to owner"
                  />
                  <Input
                    label="Read-only Token (transient)"
                    type="password"
                    value={ghToken}
                    onChange={(e) => setGhToken(e.target.value)}
                    placeholder="ghp_… (optional for public repositories)"
                    autoComplete="off"
                  />
                </div>
              )}

              {selectedSource === 'aws_snapshot' && (
                <div className="space-y-3">
                  <p className="text-xs text-ink-secondary">
                    Evaluates 7 SOC 2 predicates (Root MFA, IAM MFA, S3 Public Access Block, CloudTrail, EBS/S3 encryption, 90d keys, SG SSH).
                  </p>
                  <Textarea
                    label="AWS Snapshot JSON"
                    rows={10}
                    value={awsSnapshotText}
                    onChange={(e) => setAwsSnapshotText(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              )}

              {scanError && (
                <p className="rounded-control border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-crimson">
                  {scanError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setGhToken('');
                    setScanError(null);
                    setShowConnect(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  loading={connectAndScan.isPending}
                  disabled={!selectedSource}
                >
                  {selectedSource === 'github'
                    ? 'Run GitHub Checks'
                    : selectedSource === 'aws_snapshot'
                      ? 'Run AWS Snapshot Checks'
                      : 'Connect'}
                </Button>
              </div>
            </form>
          </Modal>
        </div>
      )}
    </div>
  );
}
