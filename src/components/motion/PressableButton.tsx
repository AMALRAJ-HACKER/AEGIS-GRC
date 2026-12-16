import { useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import * as m from 'motion/react-m';
import { useReducedMotion, type HTMLMotionProps } from 'motion/react';
import { INTERACTION, TRANSITION } from '@/lib/motion';

export interface PressableButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  loading?: boolean;
  children: ReactNode;
}

/**
 * Physical button with 0.96 press scale on pointer-down / Space / Enter
 * and fixed-width loading crossfade. Never animates when disabled or loading.
 */
export function PressableButton({
  loading = false,
  disabled = false,
  className = '',
  children,
  onKeyDown,
  onKeyUp,
  onBlur,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  ...rest
}: PressableButtonProps) {
  const prefersReduced = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const interactive = !disabled && !loading;

  const release = () => setPressed(false);

  return (
    <m.button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      animate={{
        scale: interactive && pressed && !prefersReduced ? INTERACTION.pressScale : 1,
      }}
      transition={pressed ? TRANSITION.pressIn : TRANSITION.pressOut}
      onPointerDown={(e) => {
        if (interactive) setPressed(true);
        onPointerDown?.(e);
      }}
      onPointerUp={(e) => {
        release();
        onPointerUp?.(e);
      }}
      onPointerCancel={(e) => {
        release();
        onPointerCancel?.(e);
      }}
      onPointerLeave={(e) => {
        release();
        onPointerLeave?.(e);
      }}
      onKeyDown={(e) => {
        if (interactive && (e.key === ' ' || e.key === 'Enter')) {
          setPressed(true);
        }
        onKeyDown?.(e);
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          release();
        }
        onKeyUp?.(e);
      }}
      onBlur={(e) => {
        release();
        onBlur?.(e);
      }}
      className={`inline-grid place-items-center ${className}`}
    >
      {/* Invisible footprint preserves exact button width during loading crossfade */}
      <span className="invisible col-start-1 row-start-1 inline-flex items-center justify-center gap-2">
        {children}
      </span>

      <m.span
        aria-hidden={loading || undefined}
        animate={{ opacity: loading ? 0 : 1 }}
        transition={TRANSITION.fast}
        className="col-start-1 row-start-1 inline-flex items-center justify-center gap-2"
      >
        {children}
      </m.span>

      <m.span
        aria-hidden={!loading}
        animate={{ opacity: loading ? 1 : 0, scale: loading ? 1 : 0.85 }}
        transition={TRANSITION.fast}
        className="pointer-events-none col-start-1 row-start-1 inline-flex items-center justify-center"
      >
        <Loader2 size={15} className="animate-spin text-current" />
      </m.span>
    </m.button>
  );
}
