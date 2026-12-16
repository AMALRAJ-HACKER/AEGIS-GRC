import { useEffect, useState, type ReactNode } from 'react';
import * as m from 'motion/react-m';
import { useReducedMotion } from 'motion/react';
import { INTERACTION, TRANSITION } from '@/lib/motion';

interface ExpandingActionButtonProps {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
  className?: string;
}

/**
 * Toolbar action that starts as a compact icon button and smoothly reveals its
 * label on hover, keyboard focus, or when `primary` for the current context.
 * Touch devices without hover always keep the label visible so actions are never hidden.
 */
export function ExpandingActionButton({
  icon,
  label,
  onClick,
  primary = false,
  disabled = false,
  variant = 'secondary',
  className = '',
}: ExpandingActionButtonProps) {
  const prefersReduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [touchOnly, setTouchOnly] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(hover: none)');
    setTouchOnly(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setTouchOnly(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const expanded = primary || touchOnly || hovered || focused;

  const tone =
    variant === 'primary'
      ? 'bg-accent text-white hover:bg-accent-dark border-transparent'
      : 'bg-surface text-navy border-line hover:border-line-strong hover:bg-surface-subtle/50';

  return (
    <m.button
      type="button"
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        setPressed(false);
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setPressed(false);
      }}
      onPointerDown={() => !disabled && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      layout={!prefersReduced}
      animate={{
        scale: !disabled && pressed && !prefersReduced ? INTERACTION.pressScale : 1,
      }}
      transition={pressed ? TRANSITION.pressIn : TRANSITION.pressOut}
      className={`inline-flex h-9 items-center overflow-hidden rounded-control border px-2.5 text-xs font-semibold transition-colors focus-ring disabled:cursor-not-allowed disabled:opacity-50 ${tone} ${className}`}
    >
      <span className="inline-flex shrink-0 items-center justify-center">{icon}</span>
      <m.span
        initial={false}
        animate={{
          maxWidth: expanded ? 180 : 0,
          opacity: expanded ? 1 : 0,
          marginLeft: expanded ? 6 : 0,
        }}
        transition={prefersReduced ? TRANSITION.reducedOpacity : TRANSITION.fast}
        className="overflow-hidden whitespace-nowrap"
      >
        {label}
      </m.span>
    </m.button>
  );
}
