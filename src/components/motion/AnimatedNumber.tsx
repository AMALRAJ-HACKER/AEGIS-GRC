import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { EASING, numberTweenDurationSec } from '@/lib/motion';

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  /** When true, counts up once from 0 on initial mount (for the hero readiness metric). */
  animateOnMount?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * Tweens smoothly from the previous displayed number to the next value
 * without resetting to zero or jittering layout width (tabular-nums).
 */
export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  animateOnMount = false,
  className = '',
  ariaLabel,
}: AnimatedNumberProps) {
  const prefersReduced = useReducedMotion();
  const safeTarget = Number.isFinite(value) ? value : 0;

  const [display, setDisplay] = useState<number>(() => (animateOnMount && !prefersReduced ? 0 : safeTarget));
  const currentRef = useRef<number>(animateOnMount && !prefersReduced ? 0 : safeTarget);
  const mountedRef = useRef(false);

  useEffect(() => {
    const from = currentRef.current;

    if (prefersReduced || (!mountedRef.current && !animateOnMount)) {
      mountedRef.current = true;
      currentRef.current = safeTarget;
      setDisplay(safeTarget);
      return;
    }

    mountedRef.current = true;
    if (from === safeTarget) return;

    const controls = animate(from, safeTarget, {
      duration: numberTweenDurationSec(from, safeTarget),
      ease: EASING.out,
      onUpdate: (latest) => {
        currentRef.current = latest;
        setDisplay(latest);
      },
      onComplete: () => {
        currentRef.current = safeTarget;
        setDisplay(safeTarget);
      },
    });

    return () => controls.stop();
  }, [safeTarget, animateOnMount, prefersReduced]);

  const rounded = decimals === 0 ? Math.round(display) : display;
  const formatted = rounded.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  const targetFormatted = (decimals === 0 ? Math.round(safeTarget) : safeTarget).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span className={`inline-block tabular-nums ${className}`}>
      <span aria-hidden="true">
        {prefix}
        {formatted}
        {suffix}
      </span>
      {/* Announces only the final target value once to assistive tech */}
      <span className="sr-only" aria-live="polite">
        {ariaLabel ?? `${prefix}${targetFormatted}${suffix}`}
      </span>
    </span>
  );
}
