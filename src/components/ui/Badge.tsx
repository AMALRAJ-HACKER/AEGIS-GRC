import type { ReactNode } from 'react';

type Tone = 'success' | 'warning' | 'critical' | 'info' | 'default' | 'neutral';

const TONES: Record<Tone, string> = {
  success: 'bg-emerald-light text-emerald border-emerald/25',
  warning: 'bg-amber-light text-amber-dark border-amber/25',
  critical: 'bg-crimson-light text-crimson border-crimson/25',
  info: 'bg-accent-light text-accent-dark border-accent/25',
  default: 'bg-surface-subtle text-ink-secondary border-line',
  neutral: 'bg-surface-subtle text-ink-secondary border-line',
};

export function Badge({ label, tone = 'default', className = '' }: { label: string; tone?: Tone; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 border px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wide ${TONES[tone] ?? TONES.default} ${className}`}
    >
      {label}
    </span>
  );
}

export function Dot({ tone }: { tone: Tone }) {
  const colors: Record<Tone, string> = {
    success: 'bg-emerald',
    warning: 'bg-amber2',
    critical: 'bg-crimson',
    info: 'bg-accent',
    default: 'bg-ink-muted',
    neutral: 'bg-ink-muted',
  };
  return <span className={`inline-block h-2 w-2 rounded-full ${colors[tone] ?? colors.default}`} />;
}

export type { Tone, ReactNode };
