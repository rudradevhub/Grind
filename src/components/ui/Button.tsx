'use client';

import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
type Size = 'sm' | 'md' | 'lg' | 'icon';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:opacity-90 active:opacity-100',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface-2',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
  soft: 'bg-surface-2 text-ink hover:bg-surface-3',
  danger: 'bg-danger text-white hover:opacity-90',
};

const SIZES: Record<Size, string> = {
  // Every interactive size clears the 44px touch target on mobile except `sm`,
  // which is only used inside rows that are themselves tappable.
  sm: 'h-9 px-3 text-sm rounded-[10px] gap-1.5',
  md: 'h-11 px-4 text-[15px] rounded-[12px] gap-2',
  lg: 'h-12 px-5 text-base rounded-[14px] gap-2',
  icon: 'h-11 w-11 rounded-[12px] shrink-0',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  block?: boolean;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, block = false, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      // The busy state is announced, not just spun.
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center font-medium select-none press',
        'transition-[background-color,opacity,transform] duration-[160ms]',
        'disabled:opacity-45 disabled:pointer-events-none',
        VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
      {children}
    </button>
  );
});

/** A borderless icon button for toolbars and row affordances. */
export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonProps & { label: string }
>(function IconButton({ label, className, size = 'icon', variant = 'ghost', ...rest }, ref) {
  return (
    <Button
      ref={ref}
      size={size}
      variant={variant}
      aria-label={label}
      title={label}
      className={cn('shrink-0', className)}
      {...rest}
    />
  );
});
