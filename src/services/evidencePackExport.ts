import {
  buildEvidencePackCsv,
  buildEvidencePackHtml,
  buildFrameworkEvidencePack,
  type FrameworkEvidencePack,
} from '@/lib/evidencePack';
import { logActivity } from '@/lib/format';
import { fetchControls } from '@/services/api';
import { fetchCheckResultsForOrg, fetchControlsChecksRegistry } from '@/services/checkEngine';

export async function generateFrameworkEvidencePack(params: {
  orgId: string;
  orgName: string;
  frameworkId: string;
}): Promise<FrameworkEvidencePack> {
  const [{ framework, controls }, checksRegistry, checkResults] = await Promise.all([
    fetchControls(params.orgId, params.frameworkId),
    fetchControlsChecksRegistry(),
    fetchCheckResultsForOrg(params.orgId),
  ]);

  return buildFrameworkEvidencePack({
    organizationName: params.orgName,
    framework: {
      id: framework.id,
      name: framework.name,
      version: framework.version,
    },
    controls,
    checksRegistry,
    checkResults,
  });
}

function safeSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'framework';
}

export async function exportFrameworkEvidencePack(params: {
  orgId: string;
  orgName: string;
  frameworkId: string;
  format: 'pdf' | 'csv';
}): Promise<FrameworkEvidencePack> {
  const pack = await generateFrameworkEvidencePack(params);
  const slug = safeSlug(pack.frameworkName);

  if (params.format === 'csv') {
    const csv = buildEvidencePackCsv(pack);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aegis-evidence-pack-${slug}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  } else {
    const html = buildEvidencePackHtml(pack);
    // No 'noopener' feature: with it window.open returns null and the print view never opens.
    const printWin = window.open('', '_blank');
    if (printWin) {
      try { printWin.opener = null; } catch { /* ignore */ }
    }
    if (printWin) {
      printWin.document.open();
      printWin.document.write(html);
      printWin.document.close();
      printWin.focus();
      setTimeout(() => {
        try {
          printWin.print();
        } catch {
          /* ignore if blocked */
        }
      }, 250);
    } else {
      // Popup blocked fallback: download standalone printable HTML
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `aegis-evidence-pack-${slug}.html`;
      link.click();
      URL.revokeObjectURL(url);
    }
  }

  await logActivity(params.orgId, 'evidence_pack_exported', 'framework', params.frameworkId, {
    framework_name: pack.frameworkName,
    format: params.format,
    total_controls: pack.totalControls,
    automated_controls: pack.automatedControlCount,
    not_checked_automatically: pack.manualOnlyControlCount,
  });

  return pack;
}
