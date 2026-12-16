import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as m from 'motion/react-m';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { SPRING_PHYSICAL, TRANSITION } from '@/lib/motion';

interface ExpandableCardProps {
  header: ReactNode;
  children: ReactNode;
  expanded?: boolean;
  defaultExpanded?: boolean;
  onToggle?: (open: boolean) => void;
  className?: string;
  bodyClassName?: string;
  accessibilityLabel?: string;
}

/**
 * In-place FLIP layout card: grows smoothly from its exact position,
 * reflows neighbors without page jump, fades inner content in slightly after growth,
 * collapses on Escape or Close, and returns focus to the trigger.
 */
export function ExpandableCard({
  header,
  children,
  expanded: controlledExpanded,
  defaultExpanded = false,
  onToggle,
  className = '',
  bodyClassName = '',
  accessibilityLabel,
}: ExpandableCardProps) {
  const prefersReduced = useReducedMotion();
  const [internalOpen, setInternalOpen] = useState(defaultExpanded);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const isOpen = controlledExpanded !== undefined ? controlledExpanded : internalOpen;

  const setOpen = (next: boolean) => {
    if (controlledExpanded === undefined) setInternalOpen(next);
    onToggle?.(next);
    if (!next) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen]);

  return (
    <m.div
      layout={!prefersReduced}
      transition={prefersReduced ? TRANSITION.reducedOpacity : SPRING_PHYSICAL}
      className={`rounded-card border bg-surface transition-colors ${
        isOpen ? 'border-accent/45 shadow-soft' : 'border-line shadow-card hover:border-line-strong'
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={isOpen}
          aria-label={accessibilityLabel}
          onClick={() => setOpen(!isOpen)}
          className="min-w-0 flex-1 px-4 py-3.5 text-left focus-ring"
        >
          {header}
        </button>

        {isOpen && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Collapse details"
            className="mr-2 mt-2.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-surface-subtle hover:text-navy focus-ring"
          >
            <X size={16} strokeWidth={1.9} />
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {isOpen && (
          <m.div
            key="expanded-body"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={
              prefersReduced
                ? TRANSITION.reducedOpacity
                : { duration: TRANSITION.fast.duration, delay: 0.05, ease: TRANSITION.fast.ease }
            }
            className={`border-t border-line px-4 py-3.5 ${bodyClassName}`}
          >
            {children}
          </m.div>
        )}
      </AnimatePresence>
    </m.div>
  );
}
