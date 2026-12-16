import { useEffect } from 'react';
import * as m from 'motion/react-m';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { RotateCcw } from 'lucide-react';
import { DURATION_MS, EASING, SPRING_PHYSICAL, TRANSITION } from '@/lib/motion';
import type { PendingUndoEntry } from './useUndoableAction';

interface UndoToastProps<T> {
  entry: PendingUndoEntry<T> | null;
  onUndo: (id: string) => void;
}

/**
 * Floating bottom-right undo toast with a live 6s countdown bar
 * and Cmd/Ctrl+Z keyboard shortcut while visible.
 */
export function UndoToast<T>({ entry, onUndo }: UndoToastProps<T>) {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        onUndo(entry.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entry, onUndo]);

  const remainingSec = entry
    ? Math.max(0.2, (entry.expiresAt - Date.now()) / 1000)
    : DURATION_MS.undoWindow / 1000;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 right-5 z-50 flex max-w-sm flex-col items-end"
    >
      <AnimatePresence>
        {entry && (
          <m.div
            key={entry.id}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={prefersReduced ? TRANSITION.reducedOpacity : SPRING_PHYSICAL}
            className="pointer-events-auto relative w-80 overflow-hidden rounded-card border border-navy/20 bg-navy text-white shadow-pop"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">{entry.label}</p>
                <p className="text-[11px] text-white/70">Press Cmd/Ctrl+Z to restore</p>
              </div>
              <button
                type="button"
                onClick={() => onUndo(entry.id)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-control bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/25 focus-ring"
              >
                <RotateCcw size={13} />
                Undo
              </button>
            </div>
            <m.div
              key={`${entry.id}-bar`}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: remainingSec, ease: EASING.linear }}
              style={{ transformOrigin: 'left center' }}
              className="h-0.5 w-full bg-accent-light"
            />
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
