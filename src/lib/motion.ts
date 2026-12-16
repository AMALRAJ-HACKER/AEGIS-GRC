import type { Transition } from 'motion/react';

/**
 * AEGIS GRC — Single source of truth for motion tokens.
 * Every duration, easing, spring, and physical threshold across the app
 * imports from this module.
 */

export const DURATION_MS = {
  instant: 100,
  fast: 160,
  base: 240,
  slow: 360,
  hero: 560,
  undoWindow: 6000,
} as const;

export const DURATION_S = {
  instant: DURATION_MS.instant / 1000,
  fast: DURATION_MS.fast / 1000,
  base: DURATION_MS.base / 1000,
  slow: DURATION_MS.slow / 1000,
  hero: DURATION_MS.hero / 1000,
} as const;

export const EASING = {
  /** Entrances and decelerating settles */
  out: [0.22, 1, 0.36, 1] as const,
  /** Movement between two screen positions (tabs, slides) */
  inOut: [0.4, 0, 0.2, 1] as const,
  /** Constant-rate countdown progress */
  linear: [0, 0, 1, 1] as const,
} as const;

/**
 * Critically restrained physical spring (~0.4% overshoot, well under 3%).
 * Used for physical objects: button release, expanding cards, drawers, sheets.
 */
export const SPRING_PHYSICAL = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 30,
  mass: 1,
} satisfies Transition;

export const TRANSITION = {
  pressIn: { duration: DURATION_S.instant, ease: EASING.out } satisfies Transition,
  pressOut: SPRING_PHYSICAL,
  fast: { duration: DURATION_S.fast, ease: EASING.out } satisfies Transition,
  base: { duration: DURATION_S.base, ease: EASING.inOut } satisfies Transition,
  slow: { duration: DURATION_S.slow, ease: EASING.out } satisfies Transition,
  tabIndicator: { duration: DURATION_S.base, ease: EASING.inOut } satisfies Transition,
  cardExpand: { duration: DURATION_S.slow, ease: EASING.out } satisfies Transition,
  heroDraw: { duration: DURATION_S.hero, ease: EASING.out } satisfies Transition,
  reducedOpacity: { duration: DURATION_S.fast, ease: EASING.out } satisfies Transition,
} as const;

export const INTERACTION = {
  pressScale: 0.96,
  slideOffsetPx: 20,
  listStaggerMs: 20,
  listStaggerCapMs: 300,
  maxAnimatedListRows: 100,
} as const;

/** Computes proportional tween duration (240–600ms) for number changes. */
export function numberTweenDurationSec(from: number, to: number): number {
  const delta = Math.abs(to - from);
  if (delta <= 0) return DURATION_S.base;
  const scaled = DURATION_MS.base + Math.min(360, Math.round(Math.log10(delta + 1) * 180));
  return Math.min(600, Math.max(DURATION_MS.base, scaled)) / 1000;
}
