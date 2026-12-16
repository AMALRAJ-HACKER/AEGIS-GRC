import * as m from 'motion/react-m';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { Check, Copy, Eye, EyeOff, Bell, ChevronDown, PanelLeftClose } from 'lucide-react';
import { TRANSITION } from '@/lib/motion';

export type MorphIconPair =
  | 'menu-close'
  | 'plus-check'
  | 'play-pause'
  | 'chevron'
  | 'sidebar-collapse'
  | 'eye'
  | 'copy'
  | 'bell';

interface MorphIconProps {
  pair: MorphIconPair;
  active: boolean;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

/**
 * Unified Lucide-matched icon morphing:
 * - Path `d` morph for matching-point-count pairs (menu<->close, plus<->check, play<->pause)
 * - Rotate/scale for chevron and sidebar collapse arrow
 * - Quick crossfade + scale for eye<->eye-off and copy<->copied
 * - Animated unread dot for bell
 */
export function MorphIcon({
  pair,
  active,
  size = 18,
  strokeWidth = 1.9,
  className = '',
}: MorphIconProps) {
  const prefersReduced = useReducedMotion();
  const transition = prefersReduced ? TRANSITION.reducedOpacity : TRANSITION.fast;

  // 1) Matching-segment path morphs (viewBox 0 0 24 24 matching Lucide geometry)
  if (pair === 'menu-close') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        <m.path
          animate={{ d: active ? 'M6 6L18 18' : 'M4 6L20 6' }}
          transition={transition}
        />
        <m.path
          d="M4 12L20 12"
          animate={{ opacity: active ? 0 : 1, scaleX: active ? 0.3 : 1 }}
          style={{ originX: '12px', originY: '12px' }}
          transition={transition}
        />
        <m.path
          animate={{ d: active ? 'M6 18L18 6' : 'M4 18L20 18' }}
          transition={transition}
        />
      </svg>
    );
  }

  if (pair === 'plus-check') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        {/* Morphs horizontal+vertical cross segments into two check strokes */}
        <m.path
          animate={{ d: active ? 'M4 12L9 17' : 'M5 12L19 12' }}
          transition={transition}
        />
        <m.path
          animate={{ d: active ? 'M9 17L20 6' : 'M12 5L12 19' }}
          transition={transition}
        />
      </svg>
    );
  }

  if (pair === 'play-pause') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        <m.path
          animate={{
            d: active ? 'M6 5L10 5L10 19L6 19Z' : 'M6 4L13 8.5L13 15.5L6 20Z',
          }}
          transition={transition}
        />
        <m.path
          animate={{
            d: active ? 'M14 5L18 5L18 19L14 19Z' : 'M13 8.5L19 12L19 12L13 15.5Z',
          }}
          transition={transition}
        />
      </svg>
    );
  }

  // 2) Rotate/scale transforms
  if (pair === 'chevron') {
    return (
      <m.span
        aria-hidden="true"
        animate={{ rotate: prefersReduced ? 0 : active ? 180 : 0 }}
        transition={transition}
        className={`inline-flex items-center justify-center ${className}`}
      >
        <ChevronDown size={size} strokeWidth={strokeWidth} />
      </m.span>
    );
  }

  if (pair === 'sidebar-collapse') {
    return (
      <m.span
        aria-hidden="true"
        animate={{ scaleX: prefersReduced ? 1 : active ? -1 : 1 }}
        transition={transition}
        className={`inline-flex items-center justify-center ${className}`}
      >
        <PanelLeftClose size={size} strokeWidth={strokeWidth} />
      </m.span>
    );
  }

  // 3) Bell with unread dot
  if (pair === 'bell') {
    return (
      <span className={`relative inline-flex items-center justify-center ${className}`} aria-hidden="true">
        <Bell size={size} strokeWidth={strokeWidth} />
        <AnimatePresence>
          {active && (
            <m.span
              initial={{ scale: prefersReduced ? 1 : 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: prefersReduced ? 1 : 0, opacity: 0 }}
              transition={transition}
              className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-crimson ring-2 ring-surface"
            />
          )}
        </AnimatePresence>
      </span>
    );
  }

  // 4) Crossfade + scale (eye <-> eye-off, copy <-> copied)
  const FirstIcon = pair === 'eye' ? Eye : Copy;
  const SecondIcon = pair === 'eye' ? EyeOff : Check;

  return (
    <span
      className={`relative inline-grid place-items-center ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <m.span
        animate={{ opacity: active ? 0 : 1, scale: prefersReduced ? 1 : active ? 0.78 : 1 }}
        transition={transition}
        className="col-start-1 row-start-1 inline-flex"
      >
        <FirstIcon size={size} strokeWidth={strokeWidth} />
      </m.span>
      <m.span
        animate={{ opacity: active ? 1 : 0, scale: prefersReduced ? 1 : active ? 1 : 0.78 }}
        transition={transition}
        className={`col-start-1 row-start-1 inline-flex ${pair === 'copy' && active ? 'text-emerald' : ''}`}
      >
        <SecondIcon size={size} strokeWidth={strokeWidth} />
      </m.span>
    </span>
  );
}
