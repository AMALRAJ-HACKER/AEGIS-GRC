import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/States';
import { fetchFrameworkScope, saveFrameworkScope } from '@/services/api';

/**
 * Asks the framework's scoping questions. Answering "No" marks the controls
 * behind that question Not applicable, with the reason recorded for auditors;
 * switching back to "Yes" restores them.
 */
export function ScopeModal({
  open, onClose, orgId, frameworkId, frameworkName, canEdit, onSaved,
}: {
  open: boolean;
  onClose: () => void;
  orgId: string;
  frameworkId: string;
  frameworkName: string;
  canEdit: boolean;
  onSaved?: (result: { marked_not_applicable: number; restored: number }) => void;
}) {
  const queryClient = useQueryClient();
  const scope = useQuery({
    queryKey: ['frameworkScope', orgId, frameworkId],
    queryFn: () => fetchFrameworkScope(orgId, frameworkId),
    enabled: open && !!orgId && !!frameworkId,
  });
  const [answers, setAnswers] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!scope.data) return;
    // Unanswered questions start as "Yes" (in scope), the conservative default.
    const next: Record<string, boolean> = {};
    scope.data.questions.forEach((q) => { next[q.key] = scope.data!.answers[q.key] ?? true; });
    setAnswers(next);
  }, [scope.data]);

  const save = useMutation({
    mutationFn: () => saveFrameworkScope(orgId, frameworkId, answers),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['frameworkScope', orgId, frameworkId] });
      queryClient.invalidateQueries({ queryKey: ['controls', orgId, frameworkId] });
      queryClient.invalidateQueries({ queryKey: ['frameworkStats', orgId] });
      onSaved?.(result);
      onClose();
    },
  });

  const questions = scope.data?.questions ?? [];

  return (
    <Modal open={open} onClose={onClose} title={`Scope ${frameworkName}`} wide>
      {scope.isLoading ? (
        <Spinner />
      ) : scope.isError ? (
        <p className="text-sm text-crimson">Could not load the scoping questions. Close this and try again.</p>
      ) : questions.length === 0 ? (
        <div className="space-y-3">
          <p className="text-sm text-ink-secondary">Every control in this framework applies to all organisations — there is nothing to scope.</p>
          <div className="flex justify-end"><Button size="sm" onClick={onClose}>Close</Button></div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-ink-secondary">
            Answer for your organisation. Controls behind a “No” are marked <strong>Not applicable</strong> with
            the reason recorded, so they don’t count against your score and auditors can see why. You can change
            these answers at any time.
          </p>
          <ul className="space-y-2.5">
            {questions.map((q) => (
              <li key={q.key} className="rounded-lg border border-line bg-canvas/50 p-3.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-navy">{q.question}</p>
                    {q.help && <p className="mt-0.5 text-xs text-ink-muted">{q.help}</p>}
                  </div>
                  <div role="radiogroup" aria-label={q.question} className="flex shrink-0 gap-1.5">
                    {[true, false].map((v) => (
                      <button
                        key={String(v)}
                        type="button"
                        role="radio"
                        aria-checked={answers[q.key] === v}
                        disabled={!canEdit}
                        onClick={() => setAnswers((a) => ({ ...a, [q.key]: v }))}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold focus-ring disabled:cursor-not-allowed disabled:opacity-60 ${
                          answers[q.key] === v ? 'border-navy bg-navy text-white' : 'border-line bg-surface text-ink-secondary hover:border-navy'
                        }`}
                      >
                        {v ? 'Yes' : 'No'}
                      </button>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {save.isError && <p className="text-xs text-crimson">{(save.error as Error)?.message ?? 'Could not save the scope.'}</p>}
          {!canEdit && <p className="text-xs text-ink-muted">Only administrators and GRC analysts can change the scope.</p>}
          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button size="sm" disabled={!canEdit} loading={save.isPending} onClick={() => save.mutate()}>Save scope</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
