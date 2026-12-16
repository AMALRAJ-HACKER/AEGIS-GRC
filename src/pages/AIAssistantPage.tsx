import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Bot, User, Sparkles, ArrowUp, CheckSquare, AlertTriangle } from 'lucide-react';
import { useCurrentOrg } from '@/hooks/useOrg';
import { askAI, createTask } from '@/services/api';
import { logActivity } from '@/lib/format';
import { AI_UNAVAILABLE, cleanTaskText } from '@/lib/taskMessages';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';
import { MorphIcon } from '@/components/motion/MorphIcon';

const SUGGESTIONS = [
  'Explain this control',
  'What evidence do I need?',
  'Identify gaps in my current posture',
  'Draft a policy for access control',
];

type Message = {
  role: 'user' | 'assistant';
  content: string;
  sources?: string[];
};

export function AIAssistantPage() {
  const { orgId, userId } = useCurrentOrg().data ?? { orgId: '', userId: '' };
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content:
        "I'm the AEGIS GRC assistant. Ask me about controls, risks, evidence, or compliance gaps across your active frameworks.",
      sources: ['AEGIS GRC'],
    },
  ]);
  const [input, setInput] = useState('');
  const [context, setContext] = useState('general');
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const send = async () => {
    const q = input.trim();
    if (!q || loading || !orgId) return;
    setErrorBanner(null);
    setInput('');
    setMessages((m) => [...m, { role: 'user', content: q }]);
    setLoading(true);
    try {
      const res = await askAI(orgId, q, context);
      setMessages((m) => [...m, { role: 'assistant', content: res.answer, sources: res.sources }]);
    } catch (e: any) {
      setErrorBanner(e?.message || AI_UNAVAILABLE);
    } finally {
      setLoading(false);
    }
  };

  const exportTask = async (content: string) => {
    setErrorBanner(null);
    const cleaned = cleanTaskText(content);
    if (!cleaned) {
      setErrorBanner(AI_UNAVAILABLE);
      return;
    }
    try {
      const task = await createTask(orgId, userId, {
        title: 'AI Suggestion: Follow-up action',
        description: cleaned.slice(0, 1000),
      });
      await logActivity(orgId, 'task_created', 'task', task.id, { source: 'ai' });
      queryClient.invalidateQueries({ queryKey: ['tasks', orgId] });
      navigate(`/tasks/${task.id}`);
    } catch (e: any) {
      setErrorBanner(e?.message || 'Unable to export AI response as a task.');
    }
  };

  const copy = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopied(idx);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] w-full max-w-4xl flex-col">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-medium tracking-tight text-navy">
            <Sparkles size={18} stroke="currentColor" className="text-accent" /> AI Assistant
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Context: <span className="font-medium text-navy">{context}</span> · Outputs require review by a qualified compliance professional.
          </p>
        </div>
        <select
          value={context}
          onChange={(e) => setContext(e.target.value)}
          aria-label="Assistant context"
          className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-navy focus-ring"
        >
          <option value="general">General</option>
          <option value="frameworks">Frameworks &amp; Controls</option>
          <option value="risks">Risk Register</option>
          <option value="evidence">Evidence</option>
        </select>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-2 rounded-card border border-crimson/30 bg-crimson-light px-4 py-2.5 text-xs text-crimson"
        >
          <span className="flex items-center gap-2 font-medium">
            <AlertTriangle size={14} stroke="currentColor" />
            {errorBanner}
          </span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="font-semibold underline hover:no-underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <Card className="flex flex-1 flex-col overflow-hidden">
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5 thin-scroll">
          {messages.map((m, i) => (
            <div key={i} className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : ''}`}>
              {m.role === 'assistant' && (
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-navy text-white">
                  <Bot size={15} stroke="currentColor" />
                </span>
              )}
              <div className={`max-w-[85%] space-y-2 ${m.role === 'user' ? 'text-right' : ''}`}>
                <div
                  className={`rounded-card px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-navy text-white'
                      : 'border border-line bg-surface-subtle/50 text-ink'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.content}</div>
                </div>
                {m.role === 'assistant' && (
                  <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-ink-muted">
                    {m.sources?.map((s) => (
                      <span
                        key={s}
                        className="rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-[10px] text-ink-secondary"
                      >
                        {s}
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => copy(m.content, i)}
                      className="inline-flex items-center gap-1 font-medium hover:text-navy focus-ring"
                    >
                      <MorphIcon pair="copy" active={copied === i} size={12} />
                      <span>{copied === i ? 'Copied' : 'Copy'}</span>
                    </button>
                    {i > 0 && (
                      <button
                        type="button"
                        onClick={() => exportTask(m.content)}
                        className="inline-flex items-center gap-1 font-medium hover:text-navy focus-ring"
                      >
                        <CheckSquare size={12} stroke="currentColor" />
                        <span>Export as Task</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              {m.role === 'user' && (
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/20 bg-accent-light text-accent">
                  <User size={15} stroke="currentColor" />
                </span>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex gap-3" aria-live="polite" aria-label="Generating response">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-navy text-white">
                <Bot size={15} stroke="currentColor" />
              </span>
              <div className="w-64 space-y-2 rounded-card border border-line bg-surface-subtle/50 px-4 py-3">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-3/4" />
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-line bg-surface-subtle/30 p-3 sm:p-4">
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setInput(s)}
                className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-accent hover:text-accent focus-ring"
              >
                {s}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
              placeholder="Ask about controls, risks, evidence, gaps…"
              className="flex-1 rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink focus-ring"
            />
            <Button onClick={send} loading={loading} disabled={!input.trim()} className="px-4" aria-label="Send prompt">
              <ArrowUp size={16} />
            </Button>
          </div>
          <p className="mt-2 text-center text-[10px] text-ink-muted">
            AEGIS GRC AI queries your organization workspace via RLS. Not legal advice.
          </p>
        </div>
      </Card>
    </div>
  );
}
