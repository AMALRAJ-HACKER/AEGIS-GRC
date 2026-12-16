import type { ButtonHTMLAttributes } from 'react';
import { PressableButton } from '@/components/motion/PressableButton';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-navy text-white hover:bg-navy-dark disabled:bg-navy/45',
  secondary: 'bg-surface text-navy border border-line hover:border-line-strong hover:bg-surface-subtle/40 disabled:opacity-50',
  ghost: 'bg-transparent text-ink-secondary hover:bg-surface-subtle/60 hover:text-navy disabled:opacity-50',
  danger: 'bg-crimson text-white hover:bg-red-700 disabled:bg-red-400',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
  size?: 'sm' | 'md';
}

export function Button({
  variant = 'primary',
  loading = false,
  size = 'md',
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: Props) {
  return (
    <PressableButton
      {...(rest as any)}
      type={type}
      loading={loading}
      disabled={disabled}
      className={`rounded-control font-semibold transition-colors focus-ring ${
        size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'
      } ${VARIANTS[variant]} ${className}`}
    >
      {children}
    </PressableButton>
  );
}
