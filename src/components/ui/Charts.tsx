import * as m from 'motion/react-m';
import { useReducedMotion } from 'motion/react';
import { DURATION_S, EASING, TRANSITION } from '@/lib/motion';

const TONE_COLORS: Record<string, string> = {
  crimson: '#C4322B',
  red: '#C4322B',
  amber: '#B4690E',
  orange: '#B4690E',
  blue: '#0C5E7B',
  accent: '#0C5E7B',
  emerald: '#0F7B55',
  green: '#0F7B55',
  navy: '#0F2D52',
  slate: '#5B6678',
};

function toneColor(color: string) {
  if (!color) return '#0C5E7B';
  if (color.startsWith('#') || color.startsWith('rgb') || color.startsWith('var(')) return color;
  return TONE_COLORS[color.toLowerCase()] ?? '#0C5E7B';
}

export function ComplianceRing({
  score,
  size = 80,
  label = '',
  strokeWidth = 8,
}: {
  score: number;
  size?: number;
  label?: string;
  strokeWidth?: number;
}) {
  const prefersReduced = useReducedMotion();
  const safeScore = Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 0;
  const radius = 50 - strokeWidth / 2 - 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (safeScore / 100) * circumference;
  const color = safeScore >= 70 ? '#0F7B55' : safeScore >= 40 ? '#B4690E' : '#C4322B';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={`${label ? `${label}: ` : ''}${safeScore}% complete`}
    >
      <circle cx="50" cy="50" r={radius} fill="none" stroke="#E4E2DC" strokeWidth={strokeWidth} />
      <m.circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        initial={
          prefersReduced
            ? { strokeDasharray: `${dash} ${circumference - dash}` }
            : { strokeDasharray: `0 ${circumference}` }
        }
        animate={{ strokeDasharray: `${dash} ${circumference - dash}` }}
        transition={
          prefersReduced
            ? TRANSITION.reducedOpacity
            : { duration: DURATION_S.slow, ease: EASING.out }
        }
        transform="rotate(-90 50 50)"
      />
      <text
        x="50"
        y={label ? 48 : 55}
        textAnchor="middle"
        fontSize="21"
        fontWeight={600}
        fill="#0F2D52"
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {safeScore}%
      </text>
      {label && (
        <text x="50" y="64" textAnchor="middle" fontSize="9" fill="#5B6678">
          {label}
        </text>
      )}
    </svg>
  );
}

export function StackedBar({
  segments,
  showLegend = true,
}: {
  segments: { label: string; value: number; color: string }[];
  showLegend?: boolean;
}) {
  const total = segments.reduce((sum, s) => sum + (Number(s.value) || 0), 0);

  return (
    <div className="space-y-3 text-xs">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
        {total === 0 ? (
          <div className="h-full w-full bg-surface-subtle" />
        ) : (
          segments.map((seg, i) => (
            <div
              key={i}
              title={`${seg.label}: ${seg.value}`}
              style={{
                width: `${((Number(seg.value) || 0) / total) * 100}%`,
                background: toneColor(seg.color),
              }}
              className="h-full transition-[width] duration-300 first:rounded-l-full last:rounded-r-full"
            />
          ))
        )}
      </div>
      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {segments.map((seg, i) => (
            <span key={i} className="inline-flex items-center gap-1.5 text-ink-secondary">
              <span className="h-2 w-2 rounded-full" style={{ background: toneColor(seg.color) }} />
              {seg.label}
              <span className="font-mono font-semibold text-navy tabular-nums">{seg.value}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
