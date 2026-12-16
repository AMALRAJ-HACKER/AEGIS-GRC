import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Globe, Github, Play, CheckCircle2, XCircle, HelpCircle, Copy, Check, GitPullRequest,
  ChevronDown, ChevronUp, ExternalLink, Fingerprint, AlertCircle, CalendarClock, Pause, Trash2,
} from 'lucide-react';
import { useCurrentOrg } from '@/hooks/useOrg';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, Skeleton } from '@/components/ui/States';
import {
  DOMAIN_CHECKS,
  GITHUB_SECURITY_CHECKS,
  buildGitHubFix,
  openGitHubFixPr,
  type CheckSeverity,
  type FixFile,
  type GitHubSecurityCheckId,
  type GitHubSecurityPayload,
} from '@/lib/checkEngine';
import {
  addCheckTarget,
  automationKey,
  fetchCheckTargets,
  fetchOpenCheckTasks,
  fetchRecentAutoScans,
  removeCheckTarget,
  setCheckTargetEnabled,
  type CheckTarget,
  runDomainScan,
  runGitHubSecurityScan,
  scanScore,
  type AutoScan,
  type CheckOutcome,
} from '@/services/automatedChecks';

const SEVERITY_RANK: Record<CheckSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const SEVERITY_TONE: Record<CheckSeverity, Tone> = { critical: 'critical', high: 'warning', medium: 'info', low: 'default' };
const RESULT_RANK = { fail: 0, unknown: 1, pass: 2 } as const;

function coverage() {
  const all = [...DOMAIN_CHECKS, ...GITHUB_SECURITY_CHECKS];
  const set = (k: 'soc2' | 'iso27001' | 'india') => new Set(all.flatMap((c) => [...(c.frameworks?.[k] ?? [])]));
  const india = [...set('india')];
  return {
    checks: all.length, soc2: set('soc2').size, iso: set('iso27001').size,
    dpdp: india.filter((l) => l.startsWith('DPDP')).length, certin: india.filter((l) => l.startsWith('CERT-In')).length,
  };
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((k) => (k === key ? null : k)), 1500);
    } catch { /* clipboard unavailable */ }
  };
  return { copied, copy };
}

export function AutomatedChecksPage() {
  const { orgId, userId } = useCurrentOrg().data ?? { orgId: '', userId: '' };
  const queryClient = useQueryClient();
  const cov = useMemo(coverage, []);

  const [domain, setDomain] = useState('');
  const [repoInput, setRepoInput] = useState('');
  const [token, setToken] = useState(''); // memory only, never persisted
  const [active, setActive] = useState<AutoScan | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recent = useQuery({ queryKey: ['autoScans', orgId], queryFn: () => fetchRecentAutoScans(orgId), enabled: !!orgId });
  const targets = useQuery({ queryKey: ['checkTargets', orgId], queryFn: () => fetchCheckTargets(orgId), enabled: !!orgId, retry: false });
  const refreshTargets = () => queryClient.invalidateQueries({ queryKey: ['checkTargets', orgId] });

  const monitor = useMutation({
    mutationFn: (scan: AutoScan) => addCheckTarget(orgId, userId, scan.source, scan.target),
    onSuccess: refreshTargets,
    onError: (e: any) => setError(e?.message ?? 'Could not start monitoring.'),
  });
  const toggleTarget = useMutation({
    mutationFn: (t: CheckTarget) => setCheckTargetEnabled(t.id, !t.enabled),
    onSuccess: refreshTargets,
    onError: (e: any) => setError(e?.message ?? 'Could not update monitoring.'),
  });
  const removeTarget = useMutation({
    mutationFn: (t: CheckTarget) => removeCheckTarget(t.id),
    onSuccess: refreshTargets,
    onError: (e: any) => setError(e?.message ?? 'Could not remove target.'),
  });
  const failingKeys = (active?.outcomes ?? []).filter((o) => o.result === 'fail').map((o) => automationKey(o.check.id, active!.target));
  const openTasks = useQuery({
    queryKey: ['checkTasks', orgId, active?.id],
    queryFn: () => fetchOpenCheckTasks(orgId, failingKeys),
    enabled: !!orgId && !!active?.persisted && failingKeys.length > 0,
  });
  const monitored = (scan: AutoScan) => (targets.data ?? []).some((t) => t.source === scan.source && t.target === scan.target);

  const onScanDone = (scan: AutoScan) => {
    setActive(scan);
    setError(null);
    queryClient.invalidateQueries({ queryKey: ['autoScans', orgId] });
    queryClient.invalidateQueries({ queryKey: ['checkResults', orgId] });
  };

  const domainScan = useMutation({
    mutationFn: (value: string) => runDomainScan(orgId, value),
    onSuccess: onScanDone,
    onError: (e: any) => setError(e?.message ?? 'Domain scan failed.'),
  });

  const repoScan = useMutation({
    mutationFn: ({ repo, pat }: { repo: string; pat: string }) => runGitHubSecurityScan(orgId, repo, pat),
    onSuccess: onScanDone,
    onError: (e: any) => setError(e?.message ?? 'GitHub scan failed.'),
  });

  // Read values from the form itself: browser autofill can fill a field without
  // React seeing the change, which used to leave the scan buttons disabled.
  const field = (e: FormEvent<HTMLFormElement>, name: string) =>
    String(new FormData(e.currentTarget).get(name) ?? '').trim();

  const submitDomain = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = field(e, 'domain');
    if (!orgId) { setError('Your workspace is still loading. Try again in a moment.'); return; }
    if (!value) { setError('Enter a domain to scan, such as yourcompany.com.'); return; }
    setDomain(value);
    setError(null);
    domainScan.mutate(value);
  };
  const submitRepo = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const repo = field(e, 'repository');
    const pat = field(e, 'github_token');
    if (!orgId) { setError('Your workspace is still loading. Try again in a moment.'); return; }
    if (!repo) { setError('Enter a repository as owner/repo or a GitHub URL.'); return; }
    setRepoInput(repo);
    setToken(pat);
    setError(null);
    repoScan.mutate({ repo, pat });
  };

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-medium tracking-tight text-navy sm:text-3xl">Automated Checks</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
            Scan a domain or a GitHub repository in seconds. Each result is saved as tamper-evident evidence, mapped to SOC 2,
            ISO 27001, DPDP and CERT-In, and comes with a fix. For some GitHub checks AEGIS can open the fix as a pull request.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge label={`${cov.checks} checks`} tone="info" />
          <Badge label={`${cov.soc2} SOC 2 controls`} tone="default" />
          <Badge label={`${cov.iso} ISO 27001 controls`} tone="default" />
          <Badge label={`${cov.dpdp} DPDP controls`} tone="default" />
          <Badge label={`${cov.certin} CERT-In control${cov.certin === 1 ? '' : 's'}`} tone="default" />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Domain scan" subtitle="No setup. HTTPS, HSTS, security headers, SPF, DMARC, DNSSEC, security.txt, exposed files, server clock." />
          <CardBody>
            <form onSubmit={submitDomain} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Input label="Domain" name="domain" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yourcompany.com" autoComplete="url" />
              </div>
              <Button type="submit" loading={domainScan.isPending}>
                <Globe size={15} /> Scan domain
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="GitHub repository" subtitle="Secret scanning, Dependabot, open vulnerabilities, CODEOWNERS, force pushes, Actions permissions." />
          <CardBody>
            <form onSubmit={submitRepo} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="Repository" name="repository" value={repoInput} onChange={(e) => setRepoInput(e.target.value)} placeholder="owner/repo or GitHub URL" autoComplete="off" />
                <Input
                  label="Token (optional, kept in memory)"
                  name="github_token"
                  type="password"
                  autoComplete="new-password"
                  data-1p-ignore
                  data-lpignore="true"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="github_pat_…"
                  hint="Admin read shows every check. Add Contents + Pull requests write to use Fix with PR."
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={repoScan.isPending}>
                  <Github size={15} /> Scan repository
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-card border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-crimson">
          <AlertCircle size={16} className="shrink-0" /> <span>{error}</span>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0">
          {active ? (
            <ScanResults
              scan={active}
              token={token}
              onTokenChange={setToken}
              monitorState={targets.isError ? 'unavailable' : monitored(active) ? 'on' : 'off'}
              monitoring={monitor.isPending}
              onMonitor={() => monitor.mutate(active)}
              tasks={openTasks.data ?? {}}
            />
          ) : (
            <EmptyState
              icon={<Play size={20} />}
              title="Run your first scan"
              message="Enter your company's domain above. A full scan takes about 10 seconds and needs no account or integration."
            />
          )}
        </div>

        <div className="space-y-5">
        <Card className="h-fit">
          <CardHeader title="Daily monitoring" subtitle="Re-scanned every day at 06:30 UTC. Admins are notified when a passing check starts failing." />
          <CardBody className="space-y-1.5">
            {targets.isLoading ? (
              <Skeleton className="h-11 w-full" />
            ) : targets.isError ? (
              <p className="text-xs text-amber">{(targets.error as Error)?.message}</p>
            ) : (targets.data ?? []).length === 0 ? (
              <p className="py-2 text-center text-xs text-ink-muted">Nothing monitored yet. Run a scan, then choose Monitor daily.</p>
            ) : (
              (targets.data ?? []).map((t) => (
                <div key={t.id} className={`flex items-center justify-between gap-2 rounded-control border border-line px-3 py-2 ${t.enabled ? '' : 'opacity-60'}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate text-xs font-semibold text-navy">
                      {t.source === 'domain' ? <Globe size={12} /> : <Github size={12} />}
                      <span className="truncate">{t.target}</span>
                    </div>
                    <div className="truncate text-[11px] text-ink-muted" title={t.last_error ?? undefined}>
                      {!t.enabled ? 'Paused' : t.last_run_at ? `${t.last_status ?? '—'} · ${new Date(t.last_run_at).toLocaleDateString()}` : 'First run at next schedule'}
                      {t.last_status === 'error' && t.last_error ? ` · ${t.last_error}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center">
                    <button type="button" onClick={() => toggleTarget.mutate(t)} className="flex h-9 w-9 items-center justify-center rounded text-ink-muted hover:text-navy focus-ring" aria-label={t.enabled ? `Pause ${t.target}` : `Resume ${t.target}`} title={t.enabled ? 'Pause' : 'Resume'}>
                      {t.enabled ? <Pause size={14} /> : <Play size={14} />}
                    </button>
                    <button type="button" onClick={() => removeTarget.mutate(t)} className="flex h-9 w-9 items-center justify-center rounded text-ink-muted hover:text-crimson focus-ring" aria-label={`Stop monitoring ${t.target}`} title="Remove">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card className="h-fit">
          <CardHeader title="Recent scans" subtitle="Saved evidence for this organization" />
          <CardBody className="space-y-1.5">
            {recent.isLoading ? (
              <>
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-11 w-full" />
              </>
            ) : (recent.data ?? []).length === 0 ? (
              <p className="py-3 text-center text-xs text-ink-muted">No saved scans yet.</p>
            ) : (
              (recent.data ?? []).map((s) => {
                const sc = scanScore(s.outcomes);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActive(s)}
                    className={`flex w-full items-center justify-between gap-2 rounded-control border px-3 py-2 text-left transition-colors focus-ring ${active?.id === s.id ? 'border-accent bg-accent-light/40' : 'border-line hover:bg-surface-subtle/50'}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate text-xs font-semibold text-navy">
                        {s.source === 'domain' ? <Globe size={12} /> : <Github size={12} />}
                        <span className="truncate">{s.target}</span>
                      </div>
                      <div className="text-[11px] text-ink-muted">{new Date(s.capturedAt).toLocaleString()}</div>
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold tabular-nums">
                      <span className="text-emerald">{sc.pass}</span> / <span className="text-crimson">{sc.fail}</span>
                    </span>
                  </button>
                );
              })
            )}
          </CardBody>
        </Card>
        </div>
      </div>
    </div>
  );
}

function ScanResults({
  scan, token, onTokenChange, monitorState, monitoring, onMonitor, tasks,
}: {
  tasks: Record<string, { id: string; title: string; status: string }>;
  scan: AutoScan;
  token: string;
  onTokenChange: (t: string) => void;
  monitorState: 'on' | 'off' | 'unavailable';
  monitoring: boolean;
  onMonitor: () => void;
}) {
  const sc = scanScore(scan.outcomes);
  const sorted = [...scan.outcomes].sort(
    (a, b) => RESULT_RANK[a.result] - RESULT_RANK[b.result]
      || SEVERITY_RANK[a.check.severity ?? 'low'] - SEVERITY_RANK[b.check.severity ?? 'low'],
  );
  const [fixFor, setFixFor] = useState<CheckOutcome | null>(null);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-base font-bold text-navy">
            {scan.source === 'domain' ? <Globe size={17} /> : <Github size={17} />}
            <span className="truncate">{scan.target}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
            <span>{new Date(scan.capturedAt).toLocaleString()}</span>
            {scan.sha256 && (
              <span className="inline-flex items-center gap-1 font-mono" title={scan.sha256}>
                <Fingerprint size={11} /> SHA-256 {scan.sha256.slice(0, 16)}…
              </span>
            )}
            {scan.persisted ? <span className="text-emerald">Saved as evidence</span> : null}
          </div>
          {monitorState !== 'unavailable' && (
            <div className="mt-2">
              {monitorState === 'on' ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald"><CalendarClock size={13} /> Monitored daily</span>
              ) : (
                <Button size="sm" variant="secondary" loading={monitoring} onClick={onMonitor}>
                  <CalendarClock size={13} /> Monitor daily
                </Button>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="font-display text-3xl font-medium tabular-nums text-navy">{sc.score ?? '—'}{sc.score != null && <span className="text-base">%</span>}</div>
            <div className="text-[11px] text-ink-muted">passing</div>
          </div>
          <div className="space-y-0.5 text-[11px] font-semibold tabular-nums">
            <div className="text-emerald">{sc.pass} pass</div>
            <div className="text-crimson">{sc.fail} fail</div>
            <div className="text-amber">{sc.unknown} unknown</div>
          </div>
        </div>
      </div>

      {scan.persistNote && (
        <div className="space-y-1 border-b border-line bg-amber-light/40 px-5 py-2.5 text-[11px] text-amber">
          <p>{scan.persistNote}</p>
          {scan.collector === 'browser' && scan.source === 'domain' && <p>In the browser only DNS and HTTPS can be checked; headers, security.txt and exposed files show as unknown.</p>}
        </div>
      )}

      <div className="divide-y divide-line">
        {sorted.map((o) => (
          <OutcomeRow key={o.check.id} outcome={o} scan={scan} onFix={() => setFixFor(o)} task={tasks[automationKey(o.check.id, scan.target)]} />
        ))}
      </div>

      {fixFor && scan.source === 'github_security' && (
        <FixPrModal
          outcome={fixFor}
          payload={scan.payload as GitHubSecurityPayload}
          token={token}
          onTokenChange={onTokenChange}
          onClose={() => setFixFor(null)}
        />
      )}
    </Card>
  );
}

function OutcomeRow({ outcome, scan, onFix, task }: { outcome: CheckOutcome; scan: AutoScan; onFix: () => void; task?: { id: string; title: string } }) {
  const { check, result, reason } = outcome;
  const [open, setOpen] = useState(false);
  const { copied, copy } = useCopy();
  const snippet = result === 'fail' ? check.fixSnippet?.(scan.payload) ?? null : null;
  const Icon = result === 'pass' ? CheckCircle2 : result === 'fail' ? XCircle : HelpCircle;
  const color = result === 'pass' ? 'text-emerald' : result === 'fail' ? 'text-crimson' : 'text-amber';
  const refs = [
    ...(check.frameworks?.soc2 ?? []).map((c) => `SOC 2 ${c}`),
    ...(check.frameworks?.iso27001 ?? []).map((c) => `ISO ${c}`),
    ...(check.frameworks?.india ?? []),
  ];

  return (
    <div className="px-5 py-3.5">
      <div className="flex items-start gap-3">
        <Icon size={18} className={`mt-0.5 shrink-0 ${color}`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-navy">{check.title}</span>
            {check.severity && result !== 'pass' && <Badge label={check.severity} tone={SEVERITY_TONE[check.severity]} />}
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">{reason}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {refs.map((r) => (
              <span key={r} className="rounded border border-line bg-surface-subtle/50 px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">{r}</span>
            ))}
          </div>

          {result === 'fail' && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {check.autoFixPr && scan.source === 'github_security' && (
                <Button size="sm" onClick={onFix}>
                  <GitPullRequest size={13} /> Fix with PR
                </Button>
              )}
              {task && (
                <Link to={`/tasks/${task.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline focus-ring">
                  Task opened <ExternalLink size={12} />
                </Link>
              )}
              {(check.remediation || snippet) && (
                <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline focus-ring">
                  {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />} How to fix
                </button>
              )}
            </div>
          )}

          {open && (
            <div className="mt-2 space-y-2 rounded-control border border-line bg-canvas p-3">
              {check.remediation && <p className="text-xs text-ink">{check.remediation}</p>}
              {snippet && (
                <div className="relative">
                  <pre className="thin-scroll overflow-auto rounded bg-white p-2.5 pr-10 font-mono text-[11px] text-ink">{snippet}</pre>
                  <button
                    type="button"
                    onClick={() => copy(check.id, snippet)}
                    className="absolute right-2 top-2 rounded p-1 text-ink-muted hover:text-navy focus-ring"
                    aria-label="Copy fix"
                  >
                    {copied === check.id ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FixPrModal({
  outcome, payload, token, onTokenChange, onClose,
}: {
  outcome: CheckOutcome;
  payload: GitHubSecurityPayload;
  token: string;
  onTokenChange: (t: string) => void;
  onClose: () => void;
}) {
  const id = outcome.check.id as GitHubSecurityCheckId;
  const [email, setEmail] = useState('');
  const [owners, setOwners] = useState('');
  const initial = buildGitHubFix(id, payload) as FixFile;
  const [content, setContent] = useState(initial.content);
  const [prUrl, setPrUrl] = useState<string | null>(null);

  // Regenerate the template when the inputs that shape it change.
  const regenerate = (next: { email?: string; owners?: string }) => {
    const fix = buildGitHubFix(id, payload, { contactEmail: next.email ?? email, owners: next.owners ?? owners });
    if (fix) setContent(fix.content);
  };

  const open = useMutation({
    mutationFn: () => {
      const fix = buildGitHubFix(id, payload, { contactEmail: email, owners }) as FixFile;
      return openGitHubFixPr({
        owner: payload.owner,
        repo: payload.repo,
        token,
        baseBranch: payload.repoMeta?.default_branch ?? 'main',
        checkId: id,
        fix: { ...fix, content },
      });
    },
    onSuccess: (pr) => setPrUrl(pr.url),
  });

  return (
    <Modal open onClose={onClose} title={`Fix with PR: ${outcome.check.title}`} wide>
      {prUrl ? (
        <div className="space-y-4 text-center">
          <CheckCircle2 size={36} className="mx-auto text-emerald" />
          <p className="text-sm text-navy">Pull request opened on <span className="font-mono">{payload.owner}/{payload.repo}</span>.</p>
          <a href={prUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
            View pull request <ExternalLink size={13} />
          </a>
          <p className="text-xs text-ink-muted">Once it's merged, scan the repository again to record the passing result as evidence.</p>
          <div><Button variant="secondary" onClick={onClose}>Close</Button></div>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); open.mutate(); }} className="space-y-3">
          <p className="text-xs text-ink-secondary">
            AEGIS will create a branch, commit <span className="font-mono">{initial.path}</span> and open a pull request against{' '}
            <span className="font-mono">{payload.repoMeta?.default_branch ?? 'main'}</span>. Review the file before sending.
          </p>
          {id === 'gh-security-policy' && (
            <Input label="Security contact email" type="email" value={email} placeholder={`security@${payload.owner.toLowerCase()}.com`}
              onChange={(e) => { setEmail(e.target.value); regenerate({ email: e.target.value }); }} />
          )}
          {id === 'gh-codeowners' && (
            <Input label="Code owners (users or org/team)" value={owners} placeholder={`@${payload.owner}`}
              onChange={(e) => { setOwners(e.target.value); regenerate({ owners: e.target.value }); }} />
          )}
          <Textarea label={initial.path} rows={10} value={content} onChange={(e) => setContent(e.target.value)} className="font-mono text-xs" />
          <Input
            label="GitHub token (Contents + Pull requests: write)"
            type="password"
            autoComplete="off"
            required
            value={token}
            onChange={(e) => onTokenChange(e.target.value)}
            placeholder="github_pat_…"
          />
          {open.isError && (
            <p className="rounded-control border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-crimson">{(open.error as Error)?.message}</p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={open.isPending} disabled={!token.trim() || !content.trim()}>
              <GitPullRequest size={14} /> Open pull request
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
