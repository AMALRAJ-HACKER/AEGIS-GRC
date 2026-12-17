import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Table2, AlertTriangle, ShieldCheck } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useCurrentOrg } from '@/hooks/useOrg';
import { exportAuditReport } from '@/services/auditReport';

interface FrameworkOption { id: string; name: string; supportLevel?: string }

/** Generates the framework readiness report (printable / PDF) or its control matrix (CSV). */
export function AuditReportCard({ frameworks }: { frameworks: FrameworkOption[] }) {
  const { data: orgCtx } = useCurrentOrg();
  const queryClient = useQueryClient();
  const ordered = [...frameworks].sort((a, b) => Number(b.supportLevel === 'core') - Number(a.supportLevel === 'core'));
  const [selected, setSelected] = useState<string>('');
  const fw = ordered.find((f) => f.id === selected) ?? ordered[0] ?? null;
  const [busy, setBusy] = useState<'html' | 'csv' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<{ fingerprint: string; score: number; exceptions: number } | null>(null);

  const run = async (format: 'html' | 'csv') => {
    if (!orgCtx?.orgId || !fw) return;
    setBusy(format);
    setError(null);
    try {
      const out = await exportAuditReport({
        orgId: orgCtx.orgId,
        orgName: (orgCtx.org as any)?.name ?? 'Workspace',
        frameworkId: fw.id,
        generatedBy: (orgCtx.profile as any)?.full_name || (orgCtx.profile as any)?.email || 'Unknown user',
        format,
      });
      setLast({ fingerprint: out.fingerprint, score: out.report.summary.score, exceptions: out.report.exceptions.length });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    } catch (e: any) {
      setError(e?.message || 'Could not build the report.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Auditor readiness report"
        subtitle="Everything an auditor asks for first: scope and exclusions with reasons, every control with its owner, evidence and latest automated results, open gaps, and — for DPDP and CERT-In — incident and request register performance."
        action={<ShieldCheck size={18} className="text-accent" />}
      />
      <CardBody className="space-y-4">
        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-lg border border-crimson/30 bg-crimson-light px-3.5 py-2.5 text-xs text-crimson">
            <AlertTriangle size={14} /> <span>{error}</span>
          </div>
        )}
        {ordered.length === 0 ? (
          <p className="text-xs text-ink-muted">Activate a framework first.</p>
        ) : (
          <>
            {ordered.length > 1 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Framework for the report">
                {ordered.map((f) => {
                  const active = fw?.id === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => { setSelected(f.id); setLast(null); }}
                      className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors focus-ring ${
                        active ? 'border-accent bg-accent-light font-semibold text-accent-dark' : 'border-line bg-surface text-ink-secondary hover:border-navy hover:text-navy'
                      }`}
                    >
                      {f.name}{f.supportLevel !== 'core' ? ' (preview)' : ''}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => run('html')} loading={busy === 'html'} disabled={!!busy}>
                <FileText size={14} /> Open report (save as PDF)
              </Button>
              <Button size="sm" variant="secondary" onClick={() => run('csv')} loading={busy === 'csv'} disabled={!!busy}>
                <Table2 size={14} /> Control matrix (CSV)
              </Button>
            </div>
            {last && (
              <p className="text-[11px] text-ink-secondary">
                {fw?.name}: {last.score}% verified, {last.exceptions} open item{last.exceptions === 1 ? '' : 's'}. Fingerprint{' '}
                <span className="font-mono">{last.fingerprint.slice(0, 16)}…</span> recorded in the audit log.
              </p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
