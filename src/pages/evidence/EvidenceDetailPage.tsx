import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bot,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Trash2,
  ChevronRight,
} from 'lucide-react';
import { useCurrentOrg } from '@/hooks/useOrg';
import { EvidenceReviewPanel } from '@/components/evidence/EvidenceReviewPanel';
import { fetchEvidenceItem, signedEvidenceUrl, deleteEvidence } from '@/services/api';
import { fetchEvidenceChecks } from '@/services/checkEngine';
import { fetchEvidenceExtract, saveEvidenceExtract, matchEvidence } from '@/services/agents';
import {
  checkSource,
  describeCheck,
  hasFetchError,
  isAutomatedEvidence,
  stripSensitiveFields,
} from '@/lib/checkEngine';
import { fmtDate, fmtBytes, evidenceHealth, healthLabel, healthTone, logActivity } from '@/lib/format';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { ConfirmModal } from '@/components/ui/Modal';
import { Skeleton, EmptyState } from '@/components/ui/States';
import { Badge } from '@/components/ui/Badge';
import { ExpandableCard } from '@/components/motion/ExpandableCard';

export function EvidenceDetailPage() {
  const { evidenceId } = useParams<{ evidenceId: string }>();
  const { orgId, userId } = useCurrentOrg().data ?? { orgId: '', userId: '' };
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [extractText, setExtractText] = useState('');
  const [matchResultMsg, setMatchResultMsg] = useState<string | null>(null);
  const [matchErrorMsg, setMatchErrorMsg] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const evidenceQ = useQuery({
    queryKey: ['evidenceItem', orgId, evidenceId],
    queryFn: () => fetchEvidenceItem(orgId, evidenceId!),
    enabled: !!orgId && !!evidenceId,
  });

  const item = evidenceQ.data as any;
  const isAutomated = isAutomatedEvidence(item);

  const isImage =
    ['webp', 'png', 'jpg', 'jpeg', 'gif', 'svg'].includes(String(item?.type ?? '').toLowerCase()) ||
    Boolean(item?.mime_type?.startsWith('image/')) ||
    Boolean(item?.file_path?.match(/\.(webp|png|jpe?g|gif|svg)$/i)) ||
    Boolean(item?.title?.match(/\.(webp|png|jpe?g|gif|svg)$/i));

  const previewQ = useQuery({
    queryKey: ['evidencePreview', item?.file_path],
    queryFn: () => signedEvidenceUrl(item.file_path),
    enabled: !isAutomated && !!item?.file_path && isImage,
  });

  const extractQ = useQuery({
    queryKey: ['evidenceExtract', item?.id],
    queryFn: () => fetchEvidenceExtract(item.id),
    enabled: !isAutomated && !!item?.id,
  });

  useEffect(() => {
    if (extractQ.data?.content) {
      setExtractText(extractQ.data.content);
    }
  }, [extractQ.data?.content]);

  const matchMut = useMutation({
    mutationFn: async (saveText: boolean) => {
      if (!item || !orgId || !userId) return null;
      if (saveText && extractText.trim()) {
        await saveEvidenceExtract(orgId, item.id, extractText.trim());
      }
      return matchEvidence(orgId, userId, item.id);
    },
    onSuccess: (res) => {
      setMatchErrorMsg(null);
      if (res) {
        setMatchResultMsg(
          `${res.summary} Review and approve the proposed control links in the Agent Control Room.`,
        );
      }
      queryClient.invalidateQueries({ queryKey: ['agentActions'] });
      queryClient.invalidateQueries({ queryKey: ['agentRuns'] });
      queryClient.invalidateQueries({ queryKey: ['evidenceExtract', item?.id] });
    },
    onError: (err: any) => {
      setMatchResultMsg(null);
      setMatchErrorMsg(err?.message ?? 'Matching failed.');
    },
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!item) return;
      await deleteEvidence(item.id, item.file_path);
      await logActivity(orgId, 'evidence_deleted', 'evidence', item.id, { title: item.title });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['evidence', orgId] });
      queryClient.invalidateQueries({ queryKey: ['frameworkStats', orgId] });
      navigate('/evidence');
    },
  });

  const openFile = async () => {
    if (!item?.file_path) return;
    const url = previewQ.data || (await signedEvidenceUrl(item.file_path));
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (evidenceQ.isLoading) {
    return (
      <div className="w-full max-w-4xl space-y-4" aria-busy="true" aria-label="Loading evidence item">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!item) {
    return (
      <EmptyState
        icon={<FolderOpen size={22} />}
        title="Evidence not found"
        message="This file or automated scan record may have been deleted or moved."
        action={
          <Button variant="secondary" size="sm" onClick={() => navigate('/evidence')}>
            Back to Library
          </Button>
        }
      />
    );
  }

  const h = evidenceHealth(item.expiry_date);
  const fileExt = String(item.type ?? (item.file_path?.split('.').pop() || 'FILE')).toUpperCase();

  return (
    <div className="w-full max-w-4xl space-y-5">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-navy focus-ring"
      >
        <ArrowLeft size={14} stroke="currentColor" /> Back to Evidence Library
      </button>

      <div className="border-b border-line pb-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {isAutomated ? (
            <>
              <Badge label={item.source === 'policy' ? 'Approved policy' : 'Automated'} tone={item.source === 'policy' ? 'success' : 'info'} />
              {hasFetchError(item.raw_payload) && <Badge label="FETCH FAILED" tone="critical" />}
            </>
          ) : (
            <>
              <Badge label={fileExt} tone="info" />
              <Badge
                label={
                  item.status === 'approved'
                    ? 'Approved'
                    : item.status === 'rejected'
                      ? 'Rejected'
                      : 'Pending Review'
                }
                tone={
                  item.status === 'approved'
                    ? 'success'
                    : item.status === 'rejected'
                      ? 'critical'
                      : 'warning'
                }
              />
              <Badge label={healthLabel(h)} tone={healthTone(h)} />
            </>
          )}
        </div>
        <h1 className="font-display text-2xl font-medium tracking-tight text-navy">{item.title}</h1>
        <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
          {isAutomated
            ? `${checkSource(item.source)} · ${item.account_repo_id ?? 'Automated target'}`
            : `${fmtBytes(item.file_size)} · Uploaded ${fmtDate(item.created_at)}`}
        </p>
      </div>

      {!isAutomated && <EvidenceReviewPanel item={item} />}

      {item.source === 'policy' ? (
        <Card>
          <CardBody className="space-y-2 text-sm">
            <p className="text-ink-secondary">
              Version {item.raw_payload?.version} of an approved policy, published from the policy library
              {item.reviewed_at ? ` on ${fmtDate(item.reviewed_at)}` : ''}{item.self_reviewed ? ' (self-approved)' : ''}. It is append-only: a
              new approved version replaces it as evidence.
            </p>
            <p className="font-mono text-[11px] text-ink-muted">SHA-256 of the approved text: {item.sha256_hash}</p>
            <Link to={`/policies/${item.raw_payload?.template_key ?? ''}`} className="text-xs font-semibold text-accent hover:underline">Open the policy →</Link>
          </CardBody>
        </Card>
      ) : isAutomated ? (
        <AutomatedEvidence key={item.id} item={item} orgId={orgId} />
      ) : (
        <>
          {isImage ? (
            <Card>
              <CardHeader
                title={`Visual preview (${fileExt})`}
                action={
                  <button
                    type="button"
                    onClick={openFile}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                  >
                    Full screen <ExternalLink size={12} />
                  </button>
                }
              />
              <CardBody>
                {previewQ.isLoading ? (
                  <Skeleton className="h-64 w-full" />
                ) : previewQ.data ? (
                  <div className="overflow-hidden rounded-lg border border-line bg-surface-subtle/40 p-2">
                    <img
                      src={previewQ.data}
                      alt={item.title}
                      className="mx-auto max-h-96 w-auto rounded object-contain"
                    />
                  </div>
                ) : (
                  <p className="py-12 text-center text-xs text-ink-muted">Preview could not be loaded.</p>
                )}
              </CardBody>
            </Card>
          ) : (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-surface-subtle text-navy">
                    <FileText size={20} />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-navy">{item.title}</div>
                    <div className="font-mono text-xs text-ink-muted tabular-nums">
                      {fileExt} Document · {fmtBytes(item.file_size)}
                    </div>
                  </div>
                </div>
                {item.file_path && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={openFile}>
                      <ExternalLink size={14} stroke="currentColor" /> Open / Preview
                    </Button>
                    <Button size="sm" variant="secondary" onClick={openFile}>
                      <Download size={14} stroke="currentColor" /> Download
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          )}

          {item.description && (
            <Card className="p-5 space-y-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-navy">Description &amp; Purpose</h2>
              <p className="text-sm leading-relaxed text-ink-secondary">{item.description}</p>
            </Card>
          )}

          {/* Evidence Extracts + Agent Matching (§9) */}
          <Card>
            <CardHeader
              title="AI Evidence Matching"
              subtitle="Paste document text for stronger control matching. The agent proposes control links for human approval in the Agent Control Room."
              action={<Bot size={18} className="text-accent" />}
            />
            <CardBody className="space-y-3">
              <Textarea
                label="Extracted text (optional)"
                rows={4}
                value={extractText}
                onChange={(e) => setExtractText(e.target.value)}
                placeholder="Paste policy text, control statements, or scanner output…"
              />
              {matchErrorMsg && (
                <div role="alert" className="rounded-lg border border-crimson/30 bg-crimson-light px-3 py-2 text-xs text-crimson">
                  {matchErrorMsg}
                </div>
              )}
              {matchResultMsg && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald/30 bg-emerald-light px-3.5 py-2.5 text-xs text-emerald-dark">
                  <span>{matchResultMsg}</span>
                  <Link to="/agents" className="font-semibold underline">
                    Open Agent Inbox
                  </Link>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  loading={matchMut.isPending}
                  onClick={() => matchMut.mutate(true)}
                >
                  Save text &amp; match to controls
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={matchMut.isPending}
                  onClick={() => matchMut.mutate(false)}
                >
                  Match using title only
                </Button>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Compliance Record Details" />
            <CardBody className="divide-y divide-line p-0 text-sm">
              <div className="flex items-center justify-between px-5 py-3">
                <span className="text-ink-muted">Expiry / Review Date</span>
                <span className="font-mono text-xs font-medium text-navy tabular-nums">
                  {item.expiry_date ? fmtDate(item.expiry_date) : 'None set'}
                </span>
              </div>
              <div className="flex items-center justify-between px-5 py-3">
                <span className="text-ink-muted">Uploaded By</span>
                <span className="font-medium text-navy">{item.uploader?.full_name ?? 'Organization Member'}</span>
              </div>
              <div className="flex items-center justify-between px-5 py-3">
                <span className="text-ink-muted">Linked Controls</span>
                <span className="font-mono text-xs font-medium text-navy tabular-nums">
                  {item.links?.length ?? 0} mapped
                </span>
              </div>
            </CardBody>
          </Card>

          <div className="flex justify-end">
            <Button
              size="sm"
              variant="danger"
              onClick={() => setConfirmDeleteOpen(true)}
            >
              <Trash2 size={14} stroke="currentColor" /> Delete Evidence
            </Button>
          </div>

          <ConfirmModal
            open={confirmDeleteOpen}
            onClose={() => setConfirmDeleteOpen(false)}
            onConfirm={() => deleteMut.mutate()}
            loading={deleteMut.isPending}
            danger
            title="Delete evidence permanently?"
            message={`Delete "${item.title}" permanently? Linked controls will lose this evidence and the deletion will be recorded in the audit log.`}
            confirmLabel="Delete Evidence"
          />
        </>
      )}
    </div>
  );
}

function AutomatedEvidence({
  item,
  orgId,
}: {
  orgId: string;
  item: {
    id: string;
    aws_scan_id?: string;
    aws_check_ids?: string[];
    captured_at?: string;
    created_at: string;
    source: string;
    raw_payload: unknown;
    sha256_hash?: string;
  };
}) {
  const failed = hasFetchError(item.raw_payload);
  const responses =
    item.aws_scan_id === item.id
      ? (item.raw_payload as { responses?: { id: string; title: string }[] })?.responses
      : null;

  const checksQ = useQuery({
    queryKey: ['checkResults', orgId, 'evidence', item.id],
    queryFn: () => fetchEvidenceChecks(orgId, item.aws_scan_id ?? item.id, item.aws_check_ids),
    enabled: !!orgId,
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Linked check results" />
        <CardBody className="space-y-3">
          {failed && (
            <div className="rounded-lg border border-crimson/30 bg-crimson-light px-3.5 py-2.5 text-xs text-crimson">
              The source could not be reached or returned an error. Check integration access and run the scan again.
            </div>
          )}
          {checksQ.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : checksQ.isError ? (
            <div className="space-y-2">
              <p className="text-xs text-ink-muted">Could not load linked checks.</p>
              <Button size="sm" variant="secondary" onClick={() => checksQ.refetch()}>
                Try again
              </Button>
            </div>
          ) : checksQ.data?.length ? (
            <div className="space-y-2.5">
              {checksQ.data.map((row) => {
                const summary = describeCheck(row, item.source, failed);
                return (
                  <div key={row.id} className="rounded-lg border border-line bg-canvas/50 p-3.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-navy">{summary.title}</div>
                        <div className="font-mono text-xs text-ink-muted tabular-nums">
                          {row.check_id} · rule v{row.rule_version}
                        </div>
                      </div>
                      <Badge label={summary.label} tone={summary.tone} />
                    </div>
                    <p className="text-xs text-ink-secondary">{summary.reason}</p>
                    <p className="font-mono text-[11px] text-ink-muted">{summary.metadata}</p>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">No check results are linked to this evidence.</p>
          )}
        </CardBody>
      </Card>

      {responses?.length ? (
        <Card>
          <CardHeader title={`AWS responses (${responses.length})`} subtitle="Individual API payloads captured during this scan" />
          <CardBody className="divide-y divide-line p-0">
            {responses.map(({ id, title }) => (
              <Link
                key={id}
                to={`/evidence/${id}`}
                className="flex items-center justify-between px-5 py-3 text-sm font-medium text-accent hover:bg-surface-subtle/40"
              >
                <span className="truncate">{title}</span>
                <ChevronRight size={15} className="shrink-0 text-ink-muted" />
              </Link>
            ))}
          </CardBody>
        </Card>
      ) : null}

      <ExpandableCard
        accessibilityLabel="Inspect automated evidence record and raw JSON"
        header={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-navy">Evidence record</span>
                <Badge label="Append-only" tone="info" />
              </div>
              <div className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
                Captured {new Date(item.captured_at ?? item.created_at).toLocaleString()}
              </div>
              {item.sha256_hash && (
                <div className="mt-0.5 break-all font-mono text-[11px] text-ink-muted">
                  SHA-256 {item.sha256_hash}
                </div>
              )}
            </div>
            <span className="text-xs font-semibold text-accent">Raw JSON</span>
          </div>
        }
      >
        <pre className="max-h-96 overflow-auto rounded-lg border border-line bg-surface-subtle p-3.5 font-mono text-[11px] text-ink thin-scroll">
          {JSON.stringify(stripSensitiveFields(item.raw_payload), null, 2)}
        </pre>
      </ExpandableCard>
    </div>
  );
}
