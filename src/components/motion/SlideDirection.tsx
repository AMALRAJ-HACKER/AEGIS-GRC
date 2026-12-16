import type { ReactNode } from 'react';
import * as m from 'motion/react-m';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { INTERACTION, SPRING_PHYSICAL, TRANSITION } from '@/lib/motion';

interface SlideDirectionProps {
  directionKey: string;
  direction?: 1 | -1;
  axis?: 'x' | 'y';
  children: ReactNode;
  className?: string;
}

/**
 * Short directional slide + fade aligned with navigation direction.
 * Falls back to opacity cross-fade under prefers-reduced-motion.
 */
export function SlideDirection({
  directionKey,
  direction = 1,
  axis = 'y',
  children,
  className = '',
}: SlideDirectionProps) {
  const prefersReduced = useReducedMotion();
  const offset = prefersReduced ? 0 : INTERACTION.slideOffsetPx * direction;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.div
        key={directionKey}
        initial={axis === 'x' ? { opacity: 0, x: offset } : { opacity: 0, y: offset }}
        animate={{ opacity: 1, x: 0, y: 0 }}
        exit={axis === 'x' ? { opacity: 0, x: -offset } : { opacity: 0, y: -offset }}
        transition={prefersReduced ? TRANSITION.reducedOpacity : TRANSITION.base}
        className={className}
      >
        {children}
      </m.div>
    </AnimatePresence>
  );
}

interface EdgeDrawerProps {
  open: boolean;
  onClose: () => void;
  edge?: 'left' | 'right';
  children: ReactNode;
  className?: string;
}

/**
 * Edge-anchored physical drawer using SPRING_PHYSICAL.
 * Enters from and exits toward its anchored edge.
 */
export function EdgeDrawer({
  open,
  onClose,
  edge = 'left',
  children,
  className = '',
}: EdgeDrawerProps) {
  const prefersReduced = useReducedMotion();
  const offscreenX = edge === 'left' ? '-100%' : '100%';

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={TRANSITION.fast}
            className="absolute inset-0 bg-navy/35 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <m.aside
            initial={prefersReduced ? { opacity: 0 } : { x: offscreenX }}
            animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { x: offscreenX }}
            transition={prefersReduced ? TRANSITION.reducedOpacity : SPRING_PHYSICAL}
            className={`absolute inset-y-0 ${edge === 'left' ? 'left-0' : 'right-0'} w-72 max-w-[85vw] bg-surface shadow-pop ${className}`}
          >
            {children}
          </m.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
