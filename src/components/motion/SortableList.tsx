import type { ReactNode } from 'react';
import * as m from 'motion/react-m';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { INTERACTION, TRANSITION } from '@/lib/motion';

interface SortableListProps<T> {
  items: T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  className?: string;
  itemClassName?: string;
}

/**
 * Animated list for sorting, filtering, and reordering:
 * - FLIP layout glide for surviving rows
 * - popLayout exit + fade/collapse for removed rows
 * - Stagger capped at 300ms total; falls back to instant/quick fade over 100 rows
 */
export function SortableList<T>({
  items,
  keyExtractor,
  renderItem,
  className = '',
  itemClassName = '',
}: SortableListProps<T>) {
  const prefersReduced = useReducedMotion();
  const largeList = items.length > INTERACTION.maxAnimatedListRows;
  const animateLayout = !prefersReduced && !largeList;

  if (!animateLayout) {
    return (
      <div className={className}>
        {items.map((item, idx) => (
          <div key={keyExtractor(item)} className={itemClassName}>
            {renderItem(item, idx)}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={className}>
      <AnimatePresence mode="popLayout" initial={false}>
        {items.map((item, idx) => {
          const delayMs = Math.min(idx * INTERACTION.listStaggerMs, INTERACTION.listStaggerCapMs);
          return (
            <m.div
              key={keyExtractor(item)}
              layout="position"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{
                layout: TRANSITION.base,
                opacity: { duration: TRANSITION.fast.duration, delay: delayMs / 1000 },
                y: { duration: TRANSITION.base.duration, ease: TRANSITION.base.ease, delay: delayMs / 1000 },
              }}
              className={itemClassName}
            >
              {renderItem(item, idx)}
            </m.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
