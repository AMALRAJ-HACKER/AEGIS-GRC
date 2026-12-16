import { useEffect, type ReactNode } from 'react';
import * as m from 'motion/react-m';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { SPRING_PHYSICAL, TRANSITION } from '@/lib/motion';

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={TRANSITION.fast}
            className="absolute inset-0 bg-navy/35 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <m.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={prefersReduced ? TRANSITION.reducedOpacity : SPRING_PHYSICAL}
            className={`relative w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[85vh] overflow-y-auto thin-scroll rounded-card border border-line bg-surface shadow-pop`}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-card border-b border-line bg-surface px-5 py-3.5">
              <h3 className="text-sm font-bold text-navy">{title}</h3>
              <button
                type="button"
                onClick={onClose}
                className="rounded-control p-1 text-ink-secondary hover:bg-surface-subtle hover:text-navy focus-ring"
                aria-label="Close"
              >
                <X size={18} stroke="currentColor" />
              </button>
            </div>
            <div className="p-5">{children}</div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-sm text-ink-secondary">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-control border border-line bg-surface px-4 py-2 text-sm font-semibold text-navy hover:bg-surface-subtle/50 focus-ring"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`rounded-control px-4 py-2 text-sm font-semibold text-white focus-ring ${
            danger ? 'bg-crimson hover:bg-red-700' : 'bg-navy hover:bg-navy-dark'
          } disabled:opacity-50`}
        >
          {loading ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
