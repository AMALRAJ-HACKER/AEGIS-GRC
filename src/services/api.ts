import { supabase } from '@/lib/supabase';
import { severityFromScore, notify } from '@/lib/format';
import { validateEvidenceFile } from '@/lib/fileValidation';
import { controlReadiness, isEvidenceCurrent, summarizeReadiness, type EvidenceLite, type Readiness } from '@/lib/readiness';
import { AI_UNAVAILABLE, cleanTaskText, groupOverdue, requireAIAnswer } from '@/lib/taskMessages';

// ============================================================
// Frameworks & Controls (PRD 2.3) — identical queries to the mobile app
// ============================================================

export interface FrameworkStat {
  id: string; name: string; slug: string; version: string; description: string; category: string;
  supportLevel: 'core' | 'preview';
  total: number; implemented: number; inProgress: number; notStarted: number; needsReview: number; nonCompliant: number;
  /** Readiness (see lib/readiness): applicable = total minus not applicable. */
  applicable: number; verified: number; needsEvidence: number; failing: number; notApplicable: number;
  /** verified / applicable, 0-100. Only evidence-backed controls count. */
  score: number; activated: boolean; lastAssessed: string | null;
}

/**
 * Postgres "undefined column/table": the database is behind this build
 * (migration 0023 not applied yet). Callers retry with the pre-0023 columns
 * so the app keeps working until the migration runs.
 */
export function isSchemaBehind(error: any): boolean {
  return ['42703', '42P01', 'PGRST204', 'PGRST205'].includes(error?.code);
}

/** Evidence linked to the org's control assessments, keyed by assessment id. */
async function fetchEvidenceByAssessment(orgId: string): Promise<Map<string, EvidenceLite[]>> {
  const query = (cols: string) => supabase
    .from('evidence_control_links')
    .select(`control_assessment_id, evidence:evidence!inner(${cols})`)
    .eq('evidence.organization_id', orgId);
  let { data, error } = await query('id, status, expiry_date, organization_id, reviewed_at');
  // Before migration 0026 nobody can approve evidence, so keep the earlier rule
  // (pending evidence counts) rather than zeroing every score.
  let legacy = false;
  if (isSchemaBehind(error)) {
    legacy = true;
    ({ data, error } = await query('id, status, expiry_date, organization_id'));
  }
  if (error) throw error;
  const map = new Map<string, EvidenceLite[]>();
  (data ?? []).forEach((l: any) => {
    if (!l.control_assessment_id || !l.evidence) return;
    const list = map.get(l.control_assessment_id) ?? [];
    const status = legacy && l.evidence.status === 'pending' ? 'approved' : l.evidence.status;
    list.push({ status, expiry_date: l.evidence.expiry_date });
    map.set(l.control_assessment_id, list);
  });
  return map;
}

export async function fetchFrameworkCatalog() {
  let { data, error } = await supabase.from('frameworks').select('*, framework_controls(id, retired_at)').order('category');
  if (isSchemaBehind(error)) ({ data, error } = await supabase.from('frameworks').select('*, framework_controls(id)').order('category'));
  if (error) throw error;
  return (data ?? []).map((f: any) => ({
    ...f,
    supportLevel: f.support_level === 'core' ? 'core' : 'preview',
    controlCount: (f.framework_controls ?? []).filter((c: any) => !c.retired_at).length,
    framework_controls: undefined,
  }));
}

/** Every framework with the org's readiness stats (activated = has assessments). */
export async function fetchFrameworkStats(orgId: string): Promise<FrameworkStat[]> {
  const loadAssessments = (cols: string) =>
    supabase.from('compliance_assessments').select(cols).eq('organization_id', orgId);
  const [{ data: frameworks, error: fErr }, first, evidenceByAssessment] = await Promise.all([
    supabase.from('frameworks').select('*').order('category'),
    loadAssessments('id, status, automated_status, control_id, updated_at, framework_controls!inner(framework_id, retired_at, automation_coverage)'),
    fetchEvidenceByAssessment(orgId),
  ]);
  let { data: assessments, error: aErr } = first as { data: any[] | null; error: any };
  // Older databases: without 0024 (automation_coverage), then without 0023 (retired_at).
  for (const cols of [
    'id, status, automated_status, control_id, updated_at, framework_controls!inner(framework_id, retired_at)',
    'id, status, control_id, updated_at, framework_controls!inner(framework_id)',
  ]) {
    if (!isSchemaBehind(aErr)) break;
    ({ data: assessments, error: aErr } = (await loadAssessments(cols)) as any);
  }
  if (fErr) throw fErr;
  if (aErr) throw aErr;

  return (frameworks ?? []).map((f: any) => {
    const mine = (assessments ?? []).filter(
      (a: any) => a.framework_controls?.framework_id === f.id && !a.framework_controls?.retired_at,
    );
    const count = (s: string) => mine.filter((a: any) => a.status === s).length;
    const r = summarizeReadiness(
      mine.map((a: any) => ({
        status: a.status, automatedStatus: a.automated_status,
        automationCoverage: a.framework_controls?.automation_coverage ?? null,
        evidence: evidenceByAssessment.get(a.id) ?? [],
      })),
    );
    const last = mine.map((a: any) => a.updated_at).filter(Boolean).sort().pop() ?? null;
    return {
      id: f.id, name: f.name, slug: f.slug, version: f.version, description: f.description, category: f.category,
      supportLevel: f.support_level === 'core' ? 'core' : 'preview',
      total: mine.length, implemented: count('implemented'), inProgress: count('in_progress'),
      notStarted: count('not_started'), needsReview: count('needs_review'), nonCompliant: count('non_compliant'),
      applicable: r.applicable, verified: r.verified, needsEvidence: r.needsEvidence, awaitingReview: r.awaitingReview, failing: r.failing, notApplicable: r.notApplicable,
      score: r.score, activated: mine.length > 0, lastAssessed: last,
    };
  });
}

/**
 * Activate a framework for the org: seed a not_started assessment per live
 * control, then re-apply any scope the org saved before.
 */
export async function activateFramework(orgId: string, frameworkId: string) {
  const { data: controls, error } = await supabase.from('framework_controls').select('*').eq('framework_id', frameworkId);
  if (error) throw error;
  const live = (controls ?? []).filter((c: any) => !c.retired_at);
  if (!live.length) return 0;
  const rows = live.map((c) => ({ organization_id: orgId, control_id: c.id, status: 'not_started' }));
  const { error: insErr } = await supabase.from('compliance_assessments').upsert(rows, { onConflict: 'organization_id,control_id', ignoreDuplicates: true });
  if (insErr) throw insErr;
  const { data: scope } = await supabase
    .from('framework_scopes').select('answers').eq('organization_id', orgId).eq('framework_id', frameworkId).maybeSingle();
  // (framework_scopes is missing before migration 0023: the error is ignored and nothing is re-applied.)
  if (scope?.answers && Object.keys(scope.answers).length) await saveFrameworkScope(orgId, frameworkId, scope.answers);
  return live.length;
}

// ============================================================
// Framework scope (which optional parts of a framework apply)
// ============================================================

export interface ScopeQuestion { key: string; question: string; help: string | null; sort: number }

export async function fetchFrameworkScope(orgId: string, frameworkId: string) {
  const [{ data: questions, error: qErr }, { data: scope, error: sErr }] = await Promise.all([
    supabase.from('framework_scope_questions').select('key, question, help, sort').eq('framework_id', frameworkId).order('sort'),
    supabase.from('framework_scopes').select('answers, updated_at').eq('organization_id', orgId).eq('framework_id', frameworkId).maybeSingle(),
  ]);
  if (qErr && !isSchemaBehind(qErr)) throw qErr;
  if (sErr && !isSchemaBehind(sErr)) throw sErr;
  return {
    questions: (questions ?? []) as ScopeQuestion[],
    answers: ((scope?.answers ?? {}) as Record<string, boolean>),
    answeredAt: (scope?.updated_at as string | undefined) ?? null,
  };
}

/** Saves the answers and marks out-of-scope controls Not applicable (server-side, atomic). */
export async function saveFrameworkScope(orgId: string, frameworkId: string, answers: Record<string, boolean>) {
  const { data, error } = await supabase.rpc('apply_framework_scope', { p_org: orgId, p_framework: frameworkId, p_answers: answers });
  if (error) throw error;
  return data as { marked_not_applicable: number; restored: number };
}

// ============================================================
// Control rows
// ============================================================

export interface ControlRow {
  assessmentId: string | null; controlId: string; controlCode: string; title: string; description: string;
  category: string; guidance: string; status: string; notes: string | null; updatedAt: string | null;
  ownerId: string | null; ownerName: string | null; evidenceCount: number;
  /** Linked evidence that is not rejected or expired. */
  currentEvidenceCount: number;
  /** From automated checks (migration 0021): passing | failing | partial. */
  automatedStatus: 'passing' | 'failing' | 'partial' | null; statusSetBy: 'manual' | 'automation' | 'scope';
  /** What an auditor expects to see (migration 0023). */
  evidenceGuidance: string | null; reviewFrequency: string | null;
  applicabilityKey: string | null; naReason: string | null;
  /** 'partial': automated checks support this control but cannot prove it alone (migration 0024). */
  automationCoverage: 'full' | 'partial' | null;
  readiness: Readiness;
  /** Periodic review (migration 0026). */
  lastReviewedAt: string | null; nextReviewDue: string | null;
}

// ============================================================
// Controls
// ============================================================

export async function fetchControls(orgId: string, frameworkId: string) {
  const [{ data: fw, error: fwErr }, { data: controls, error: cErr }, { data: assessments, error: aErr }, evidenceByAssessment] = await Promise.all([
    supabase.from('frameworks').select('*').eq('id', frameworkId).single(),
    supabase.from('framework_controls').select('*').eq('framework_id', frameworkId).order('control_id'),
    supabase
      .from('compliance_assessments')
      .select('*, owner:profiles!compliance_assessments_owner_id_fkey(full_name)')
      .eq('organization_id', orgId),
    fetchEvidenceByAssessment(orgId),
  ]);
  if (fwErr) throw fwErr; if (cErr) throw cErr; if (aErr) throw aErr;
  const byControl = new Map((assessments ?? []).map((a: any) => [a.control_id, a]));
  const rows: ControlRow[] = (controls ?? [])
    .filter((c: any) => !c.retired_at)
    .map((c: any) => {
      const a = byControl.get(c.id) as any;
      const evidence = a?.id ? (evidenceByAssessment.get(a.id) ?? []) : [];
      const status = a?.status ?? 'not_started';
      const automatedStatus = a?.automated_status ?? null;
      return {
        assessmentId: a?.id ?? null, controlId: c.id, controlCode: c.control_id, title: c.title,
        description: c.description ?? '', category: c.category ?? 'General', guidance: c.implementation_guidance ?? '',
        status, notes: a?.implementation_notes ?? null, updatedAt: a?.updated_at ?? null,
        ownerId: a?.owner_id ?? null, ownerName: a?.owner?.full_name ?? null,
        evidenceCount: evidence.length,
        currentEvidenceCount: evidence.filter((e) => isEvidenceCurrent(e)).length,
        automatedStatus,
        statusSetBy: a?.status_set_by === 'automation' ? 'automation' : a?.status_set_by === 'scope' ? 'scope' : 'manual',
        evidenceGuidance: c.evidence_guidance ?? null, reviewFrequency: c.review_frequency ?? null,
        applicabilityKey: c.applicability_key ?? null, naReason: a?.na_reason ?? null,
        automationCoverage: c.automation_coverage ?? null,
        lastReviewedAt: a?.last_reviewed_at ?? null, nextReviewDue: a?.next_review_due ?? null,
        readiness: controlReadiness({ status, automatedStatus, automationCoverage: c.automation_coverage ?? null, evidence }),
      };
    });
  return { framework: fw, controls: rows };
}

export async function fetchControlActivity(assessmentId: string) {
  const { data, error } = await supabase
    .from('activity_logs')
    .select('*, actor:profiles(full_name)')
    .eq('resource_id', assessmentId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  return data ?? [];
}

// ============================================================
// Assessment management
// ============================================================

export async function setAssessmentStatus(assessmentId: string, status: string, notes?: string | null, naReason?: string | null) {
  if (status === 'not_applicable' && !naReason?.trim()) {
    throw new Error('Give a reason before marking a control Not applicable — auditors ask for it.');
  }
  const { error } = await supabase.from('compliance_assessments')
    .update({
      status,
      ...(notes !== undefined ? { implementation_notes: notes } : {}),
      na_reason: status === 'not_applicable' ? naReason!.trim() : null,
      scope_prior_status: null,
      last_assessed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', assessmentId);
  if (error) throw error;
}

export async function setAssessmentNotes(assessmentId: string, notes: string | null) {
  const { error } = await supabase
    .from('compliance_assessments')
    .update({ implementation_notes: notes, updated_at: new Date().toISOString() })
    .eq('id', assessmentId);
  if (error) throw error;
}

export async function setAssessmentOwner(assessmentId: string, ownerId: string | null) {
  const { error } = await supabase.from('compliance_assessments').update({ owner_id: ownerId, updated_at: new Date().toISOString() }).eq('id', assessmentId);
  if (error) throw error;
}

// ============================================================
// Risks (PRD 2.4)
// ============================================================

export async function fetchRisks(orgId: string, options?: { includeArchived?: boolean }) {
  let query = supabase
    .from('risks')
    .select('*, owner:profiles!risks_owner_id_fkey(full_name)')
    .eq('organization_id', orgId)
    .order('created_at', { ascending: false });
  if (!options?.includeArchived) {
    query = query.is('archived_at', null);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function archiveRisk(id: string, archived = true) {
  const { error } = await supabase
    .from('risks')
    .update({
      archived_at: archived ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw error;
}

export async function fetchRiskHistory(riskId: string) {
  const { data, error } = await supabase.from('risk_history')
    .select('*, actor:profiles(full_name)').eq('risk_id', riskId).order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return data ?? [];
}

export async function createRisk(orgId: string, userId: string, fields: any) {
  const inherent = fields.likelihood * fields.impact;
  const residual = fields.residual_likelihood && fields.residual_impact ? fields.residual_likelihood * fields.residual_impact : null;
  const { data, error } = await supabase.from('risks').insert({
    organization_id: orgId, title: fields.title, description: fields.description ?? null, category: fields.category ?? null,
    likelihood: fields.likelihood, impact: fields.impact, severity: severityFromScore(inherent),
    residual_likelihood: fields.residual_likelihood ?? null, residual_impact: fields.residual_impact ?? null,
    residual_score: residual, existing_safeguards: fields.existing_safeguards ?? null,
    mitigation_plan: fields.mitigation_plan ?? null, target_date: fields.target_date || null,
    status: fields.status ?? 'open', owner_id: userId,
  }).select().single();
  if (error) throw error;
  return data;
}

export async function updateRisk(id: string, fields: any, orgId?: string) {
  const patch: any = { ...fields, updated_at: new Date().toISOString() };
  if (fields.likelihood && fields.impact) {
    patch.severity = severityFromScore(fields.likelihood * fields.impact);
  }
  if (fields.residual_likelihood && fields.residual_impact) {
    patch.residual_score = fields.residual_likelihood * fields.residual_impact;
  }
  let query = supabase.from('risks').update(patch).eq('id', id);
  if (orgId) {
    query = query.eq('organization_id', orgId);
  }
  const { error } = await query;
  if (error) throw error;
}

export async function addRiskHistory(riskId: string, userId: string, field: string, oldValue: any, newValue: any) {
  await supabase.from('risk_history').insert({
    risk_id: riskId, changed_by: userId, field_changed: field,
    old_value: oldValue == null ? null : String(oldValue), new_value: newValue == null ? null : String(newValue),
  });
}

// ============================================================
// Tasks & Approvals (PRD 2.7)
// ============================================================

export async function fetchTasks(orgId: string) {
  const { data, error } = await supabase.from('tasks').select(`
    *, assignee:profiles!tasks_assigned_to_fkey(full_name),
    risk:linked_risk_id(title), assessment:linked_control_id(id, framework_controls(id, framework_id, control_id, title))
  `).eq('organization_id', orgId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((task: any) => ({
    ...task,
    title: cleanTaskText(task.title ?? '') || 'Untitled task',
    description: task.description ? cleanTaskText(task.description) : null,
  }));
}

export async function createTask(orgId: string, userId: string, fields: any) {
  if ([fields.title, fields.description].some((value) =>
    typeof value === 'string' && cleanTaskText(value) !== value.trim()
  )) {
    throw new Error(AI_UNAVAILABLE);
  }
  const linked_control_id =
    fields.linked_control_id && String(fields.linked_control_id).trim() !== ''
      ? fields.linked_control_id
      : null;

  const linked_risk_id =
    fields.linked_risk_id && String(fields.linked_risk_id).trim() !== ''
      ? fields.linked_risk_id
      : null;

  const due_date =
    fields.due_date && String(fields.due_date).trim() !== '' ? fields.due_date : null;

  const assigned_to =
    fields.assigned_to && String(fields.assigned_to).trim() !== '' ? fields.assigned_to : userId;

  const { data, error } = await supabase
    .from('tasks')
    .insert({
      organization_id: orgId,
      title: fields.title,
      description: fields.description ?? null,
      priority: fields.priority ?? 'medium',
      due_date,
      assigned_to,
      created_by: userId,
      linked_control_id,
      linked_risk_id,
    })
    .select()
    .single();
  if (error) throw error;

  if (assigned_to && assigned_to !== userId) {
    await notify(assigned_to, orgId, 'task', 'New task assigned', fields.title, 'task', data.id);
  }
  return data;
}

export async function updateTask(id: string, fields: any, ctx?: { orgId?: string; actorId?: string }) {
  let current: any = null;
  if (fields.assigned_to && ctx?.orgId) {
    const { data } = await supabase.from('tasks').select('assigned_to, title, organization_id').eq('id', id).single();
    current = data;
  }

  const { error } = await supabase.from('tasks').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;

  if (fields.assigned_to && current && fields.assigned_to !== current.assigned_to && ctx?.orgId) {
    const orgId = ctx.orgId || current.organization_id;
    if (fields.assigned_to !== ctx.actorId) {
      await notify(fields.assigned_to, orgId, 'task', 'Task assigned to you', fields.title || current.title, 'task', id);
    }
  }
}

export async function fetchComments(taskId: string) {
  const { data, error } = await supabase.from('task_comments').select('*, user:profiles(full_name)').eq('task_id', taskId).order('created_at');
  if (error) throw error;
  return data ?? [];
}

export async function addComment(taskId: string, userId: string, comment: string) {
  const { error } = await supabase.from('task_comments').insert({ task_id: taskId, user_id: userId, comment });
  if (error) throw error;
}

// ============================================================
// Evidence (PRD 2.5)
// ============================================================

const EVIDENCE_DETAILS = '*, uploader:profiles!evidence_owner_id_fkey(full_name), links:evidence_control_links(control_assessment_id)';

export async function fetchEvidence(orgId: string) {
  // Show a single index row for each AWS live scan. Fetch individual API bodies on demand.
  const { data, error } = await supabase
    .from('evidence')
    .select(EVIDENCE_DETAILS)
    .eq('organization_id', orgId)
    .or('source.neq.aws_live,raw_payload->responses.not.is.null')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchEvidenceItem(orgId: string, id: string) {
  const { data, error } = await supabase
    .from('evidence')
    .select(EVIDENCE_DETAILS)
    .eq('organization_id', orgId)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchEvidenceLinks(evidenceId: string) {
  const { data, error } = await supabase.from('evidence_control_links')
    .select('control_assessment_id, assessment:compliance_assessments(id, status, framework_controls(control_id, title, framework_id, frameworks(name)))')
    .eq('evidence_id', evidenceId);
  if (error) throw error;
  return data ?? [];
}

/** Upload binary to the private evidence bucket (path: orgId/timestamp_name), then insert the row. */
export async function uploadEvidence(
  orgId: string,
  userId: string,
  file: { uri?: string; blob?: Blob; name: string; mimeType?: string; size?: number },
  meta: { title: string; description?: string; expiry?: string; assessmentId?: string | null },
) {
  const check = validateEvidenceFile(file);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid file artifact.');
  }

  const path = `${orgId}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const body: any = file.blob ?? file.uri;
  // Fingerprint the exact bytes uploaded, so the file can be checked later.
  let sha256: string | null = null;
  if (file.blob && typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', await file.blob.arrayBuffer());
      sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch { /* hashing is best-effort */ }
  }
  const contentType = file.mimeType || 'application/octet-stream';
  const { error: upErr } = await supabase.storage.from('evidence').upload(path, body, {
    contentType,
    upsert: false,
    cacheControl: '3600',
  });
  if (upErr) throw upErr;

  const row = {
    organization_id: orgId, title: meta.title, description: meta.description ?? null,
    type: file.name.split('.').pop()?.toLowerCase() ?? null, file_path: path, file_size: file.size ?? null,
    mime_type: file.mimeType ?? null, expiry_date: meta.expiry || null, owner_id: userId,
  };
  // file_sha256 arrives with migration 0026; older databases get the row without it.
  let { data, error } = await supabase.from('evidence').insert({ ...row, ...(sha256 ? { file_sha256: sha256 } : {}) }).select().single();
  if (error && sha256 && isSchemaBehind(error)) ({ data, error } = await supabase.from('evidence').insert(row).select().single());
  if (error) throw error;

  if (meta.assessmentId) {
    await supabase.from('evidence_control_links').insert({ evidence_id: data.id, control_assessment_id: meta.assessmentId });
    await supabase.from('compliance_assessments').update({ updated_at: new Date().toISOString() }).eq('id', meta.assessmentId);
  }
  return data;
}

export async function linkEvidenceToControl(evidenceId: string, assessmentId: string) {
  const { error } = await supabase.from('evidence_control_links').insert({ evidence_id: evidenceId, control_assessment_id: assessmentId });
  if (error && error.code !== '23505') throw error; // ignore already-linked
}

export async function signedEvidenceUrl(path: string) {
  const { data, error } = await supabase.storage.from('evidence').createSignedUrl(path, 60);
  if (error) throw error;
  return data.signedUrl;
}

export async function deleteEvidence(id: string, path: string, orgId?: string) {
  await supabase.storage.from('evidence').remove([path]);
  let query = supabase.from('evidence').delete().eq('id', id);
  if (orgId) {
    query = query.eq('organization_id', orgId);
  }
  const { error } = await query;
  if (error) throw error;
}

// ============================================================
// Team & Org (PRD 2.10)
// ============================================================

export async function fetchMembers(orgId: string) {
  const { data, error } = await supabase.from('organization_memberships')
    .select('*, profile:profiles(email, full_name, job_title)').eq('organization_id', orgId).order('created_at');
  if (error) throw error;
  return data ?? [];
}

export async function createInvitation(orgId: string, email: string, role: string, invitedBy: string) {
  const { data, error } = await supabase.from('invitations').upsert(
    { organization_id: orgId, email: email.toLowerCase().trim(), role, invited_by: invitedBy },
    { onConflict: 'organization_id,email' },
  ).select().single();
  if (error) throw error;
  return data;
}

export async function fetchInvitations(orgId: string) {
  const { data, error } = await supabase.from('invitations').select('*').eq('organization_id', orgId).order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Redeem an invite token (supabase/migrations/0007_accept_invitation.sql). */
export async function acceptInvitation(token: string) {
  const { data, error } = await supabase.rpc('accept_invitation', { invite_token: token });
  if (error) throw error;
  return data as { organization_id: string; role: string }[];
}

export async function updateOrg(orgId: string, fields: any) {
  const { error } = await supabase.from('organizations').update(fields).eq('id', orgId);
  if (error) throw error;
}

export async function updateProfile(userId: string, fields: any) {
  const { error } = await supabase.from('profiles').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', userId);
  if (error) throw error;
}

export async function uploadAvatar(userId: string, file: File) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? 'png';
  const path = `${userId}/avatar.${ext}`;
  const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
  if (upErr) throw upErr;
  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  const url = `${data.publicUrl}?v=${Date.now()}`; // cache-buster
  await updateProfile(userId, { avatar_url: url });
  return url;
}

// ============================================================
// Notifications & Activity (PRD 2.9 / 2.8)
// ============================================================

export async function fetchNotifications(userId: string) {
  const { data, error } = await supabase.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return groupOverdue(data ?? []);
}

export async function markAllRead(userId: string) {
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('user_id', userId).eq('is_read', false);
  if (error) throw error;
}

export async function markRead(notificationIds: string | string[]) {
  const ids = Array.isArray(notificationIds) ? notificationIds : [notificationIds];
  if (!ids.length) return;
  const { error } = await supabase.from('notifications').update({ is_read: true }).in('id', ids);
  if (error) throw error;
}

export async function fetchActivity(orgId: string) {
  const { data, error } = await supabase.from('activity_logs')
    .select('*, actor:profiles(full_name)').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(30);
  if (error) throw error;
  return data ?? [];
}

// ============================================================
// AI Assistant (PRD 2.6) — via Edge Function, key never on client
// ============================================================

export async function askAI(orgId: string, query: string, context?: string): Promise<{ answer: string; sources: string[] }> {
  try {
    const { data, error } = await supabase.functions.invoke('ai-assistant', {
      body: { query, organization_id: orgId, context: context ?? 'general' },
    });
    if (!error) return requireAIAnswer(data);
  } catch {
    // Never display provider errors or turn an offline response into a task.
  }
  throw new Error(AI_UNAVAILABLE);
}
/** Create a new framework for the org — seeds not_started assessments per control. */
export async function createFramework(orgId: string, fields: { name: string; category: string; version?: string; description?: string }) {
  // Custom frameworks belong to the org (migration 0028); only its admins can write them.
  const { data, error } = await supabase.from('frameworks').insert({
    name: fields.name.trim(), slug: customFrameworkSlug(orgId, fields.name), category: fields.category.trim(),
    version: fields.version?.trim() ?? '', description: fields.description?.trim() ?? '',
    is_demo: false, owner_organization_id: orgId,
  }).select().single();
  if (error) throw error;
  if (!data?.id) return data;
  // Seed assessments only if this framework already has controls (activateFramework pattern);
  // a brand-new custom framework may have 0 controls — that is valid, not an error.
  try { await activateFramework(orgId, data.id); } catch { /* framework created; seeding is best-effort */ }
  return data;
}

/** Slugs are globally unique; suffix custom ones with the org so tenants never collide. */
function customFrameworkSlug(orgId: string, name: string) {
  const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'framework';
  return `${base}-${orgId.slice(0, 8)}`;
}

export async function cloneFramework(orgId: string, sourceId: string, newName: string) {
  const { data: src, error: sErr } = await supabase.from('frameworks').select('*').eq('id', sourceId).single();
  if (sErr) throw sErr;
  const { data: cloned, error: cErr } = await supabase.from('frameworks').insert({
    name: newName.trim(), slug: customFrameworkSlug(orgId, newName), category: src?.category ?? 'Custom',
    version: src?.version ?? '1.0', description: src?.description ?? '', is_demo: false, owner_organization_id: orgId,
  }).select().single();
  if (cErr) throw cErr;
  if (cloned?.id) {
    const { data: controls } = await supabase.from('framework_controls').select('*').eq('framework_id', sourceId);
    if (controls?.length) {
      const rows = controls.map((c: any) => ({
        framework_id: cloned.id, control_id: c.control_id, title: c.title,
        description: c.description ?? null, category: c.category ?? null,
        implementation_guidance: c.implementation_guidance ?? null,
      }));
      await supabase.from('framework_controls').insert(rows);
      try { await activateFramework(orgId, cloned.id); } catch { /* best-effort */ }
    }
  }
  return cloned;
}

export async function addFrameworkControls(frameworkId: string, controls: Array<{ control_id: string; title: string; description?: string; category?: string; implementation_guidance?: string }>) {
  const rows = controls.map((c) => ({
    framework_id: frameworkId, control_id: c.control_id.trim(), title: c.title.trim(),
    description: c.description?.trim() || null, category: c.category?.trim() || null,
    implementation_guidance: c.implementation_guidance?.trim() || null,
  }));
  const { error } = await supabase.from('framework_controls').insert(rows);
  if (error) throw error;
  return rows.length;
}

// ============================================================
// Control workflow (migration 0026): evidence review, periodic reviews, owners
// ============================================================

function workflowError(error: any): Error {
  if (isSchemaBehind(error) || error?.code === 'PGRST202') {
    return new Error('Evidence and control reviews are not set up yet. Run migration 0026_control_workflow.sql in Supabase.');
  }
  return new Error(error?.message ?? 'Something went wrong.');
}

/** Approve or reject uploaded evidence. The database enforces who may review. */
export async function reviewEvidence(evidenceId: string, decision: 'approved' | 'rejected', note?: string) {
  const { data, error } = await supabase.rpc('review_evidence', { p_evidence: evidenceId, p_decision: decision, p_note: note?.trim() || null });
  if (error) throw workflowError(error);
  return data;
}

export async function recordControlReview(assessmentId: string, outcome: 'effective' | 'needs_work', note: string) {
  const { data, error } = await supabase.rpc('record_control_review', { p_assessment: assessmentId, p_outcome: outcome, p_note: note.trim() });
  if (error) throw workflowError(error);
  return data;
}

export interface ControlReview {
  id: string; reviewed_at: string; outcome: 'effective' | 'needs_work'; note: string; evidence_count: number;
  next_review_due: string | null; reviewer?: { full_name: string | null } | null;
}

export async function fetchControlReviews(assessmentId: string): Promise<ControlReview[]> {
  const { data, error } = await supabase
    .from('control_reviews')
    .select('id, reviewed_at, outcome, note, evidence_count, next_review_due, reviewer:profiles!control_reviews_reviewed_by_fkey(full_name)')
    .eq('assessment_id', assessmentId)
    .order('reviewed_at', { ascending: false });
  if (error) {
    if (isSchemaBehind(error)) return [];
    throw error;
  }
  return (data ?? []) as unknown as ControlReview[];
}

/** Opens tasks for reviews due within 14 days (also run daily by pg_cron). Never throws. */
export async function syncReviewTasks(orgId: string): Promise<number> {
  const { data, error } = await supabase.rpc('sync_review_tasks', { p_org: orgId });
  return error ? 0 : Number(data ?? 0);
}

export async function bulkAssignOwner(assessmentIds: string[], ownerId: string | null) {
  if (!assessmentIds.length) return 0;
  const { error } = await supabase
    .from('compliance_assessments')
    .update({ owner_id: ownerId, updated_at: new Date().toISOString() })
    .in('id', assessmentIds);
  if (error) throw error;
  return assessmentIds.length;
}

export interface PendingEvidence {
  id: string; title: string; created_at: string; owner_id: string | null; expiry_date: string | null;
  uploader?: { full_name: string | null } | null;
  links?: { control_assessment_id: string }[];
}

/** Uploaded evidence waiting for a reviewer. */
export async function fetchPendingEvidence(orgId: string): Promise<PendingEvidence[]> {
  const { data, error } = await supabase
    .from('evidence')
    .select('id, title, created_at, owner_id, expiry_date, uploader:profiles!evidence_owner_id_fkey(full_name), links:evidence_control_links(control_assessment_id)')
    .eq('organization_id', orgId)
    .eq('source', 'manual')
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as unknown as PendingEvidence[];
}
