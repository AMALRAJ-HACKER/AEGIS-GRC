import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import * as m from 'motion/react-m';
import { useReducedMotion } from 'motion/react';
import { TRANSITION } from '@/lib/motion';

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  badge?: number;
  icon?: ReactNode;
}

interface TabIndicatorProps<T extends string> {
  tabs: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
  variant?: 'underline' | 'pill';
  ariaLabel?: string;
  className?: string;
}

/**
 * Shared layoutId tab indicator that slides between tabs, morphs its width
 * to match each label, and tracks keyboard arrow focus cleanly.
 */
export function TabIndicator<T extends string>({
  tabs,
  active,
  onChange,
  variant = 'underline',
  ariaLabel = 'Section tabs',
  className = '',
}: TabIndicatorProps<T>) {
  const layoutId = useId();
  const prefersReduced = useReducedMotion();
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLButtonElement>) => {
    let nextIndex = -1;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabs.length - 1;

    if (nextIndex >= 0) {
      e.preventDefault();
      btnRefs.current[nextIndex]?.focus();
      onChange(tabs[nextIndex].id);
    }
  };

  if (variant === 'pill') {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`inline-flex w-fit shrink-0 items-center rounded-control border border-line bg-surface p-0.5 ${className}`}
      >
        {tabs.map((t, idx) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => { btnRefs.current[idx] = el; }}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onChange(t.id)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              className={`relative z-10 inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors focus-ring ${
                isActive ? 'text-white' : 'text-ink-secondary hover:text-navy'
              }`}
            >
              {isActive && (
                <m.span
                  layoutId={`${layoutId}-pill`}
                  transition={prefersReduced ? TRANSITION.reducedOpacity : TRANSITION.tabIndicator}
                  className="absolute inset-0 -z-10 rounded-[6px] bg-navy shadow-card"
                />
              )}
              {t.icon}
              <span>{t.label}</span>
              {typeof t.badge === 'number' && t.badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                    isActive ? 'bg-white/20 text-white' : 'bg-surface-subtle text-ink-secondary'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line ${className}`}
    >
      {tabs.map((t, idx) => {
        const isActive = active === t.id;
        return (
          <button
            key={t.id}
            ref={(el) => { btnRefs.current[idx] = el; }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            className={`relative shrink-0 whitespace-nowrap px-3.5 py-2.5 text-xs font-semibold transition-colors focus-ring ${
              isActive ? 'text-accent' : 'text-ink-secondary hover:text-navy'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              {t.icon}
              <span>{t.label}</span>
            </span>
            {typeof t.badge === 'number' && t.badge > 0 && (
              <span className="ml-1.5 rounded-full bg-surface-subtle px-1.5 py-0.5 text-[10px] text-ink-secondary tabular-nums">
                {t.badge}
              </span>
            )}
            {isActive && (
              <m.span
                layoutId={`${layoutId}-line`}
                transition={prefersReduced ? TRANSITION.reducedOpacity : TRANSITION.tabIndicator}
                className="absolute inset-x-1 bottom-0 h-0.5 rounded-t bg-accent"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
