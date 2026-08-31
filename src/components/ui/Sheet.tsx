'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { IconButton } from './Button';
import { lockScroll, unlockScroll } from '@/lib/scrollLock';

/**
 * One modal component with two shapes: a bottom sheet on phones, a centred
 * dialog from `sm` up. Having a single component means focus trapping, escape
 * handling and scroll locking are implemented once instead of diverging.
 *
 * Built on <dialog> so the browser supplies the top layer, inertness of the page
 * behind, and Escape-to-close. The only manual work is scroll locking and
 * restoring focus, which <dialog> does not do.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);

  // Tracks whether *this* sheet currently holds a scroll lock, so it releases
  // exactly the one it took and never someone else's.
  const holdsLock = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (open && !el.open) {
      restoreFocus.current = document.activeElement as HTMLElement | null;
      el.showModal();
      if (!holdsLock.current) {
        lockScroll();
        holdsLock.current = true;
      }
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    if (open) return;
    if (holdsLock.current) {
      unlockScroll();
      holdsLock.current = false;
    }
    restoreFocus.current?.focus?.();
    restoreFocus.current = null;
  }, [open]);

  // Unmounting while open would otherwise leave a lock nobody can release.
  useEffect(
    () => () => {
      if (holdsLock.current) {
        unlockScroll();
        holdsLock.current = false;
      }
    },
    [],
  );

  const onCancel = useCallback(
    (e: React.SyntheticEvent<HTMLDialogElement>) => {
      e.preventDefault();
      onClose();
    },
    [onClose],
  );

  // Clicking the backdrop closes. The check compares against the dialog itself
  // because the backdrop is not a separate node.
  const onClick = useCallback(
    (e: React.MouseEvent<HTMLDialogElement>) => {
      if (e.target === ref.current) onClose();
    },
    [onClose],
  );

  return (
    <dialog
      ref={ref}
      onCancel={onCancel}
      onClose={onClose}
      onClick={onClick}
      aria-labelledby="sheet-title"
      className={cn(
        'w-full max-w-full m-0 p-0 bg-transparent text-ink',
        'backdrop:bg-black/40 backdrop:backdrop-blur-[2px]',
        // Mobile: pinned to the bottom. Desktop: centred.
        'fixed bottom-0 left-0 top-auto translate-x-0',
        'sm:top-1/2 sm:left-1/2 sm:bottom-auto sm:-translate-x-1/2 sm:-translate-y-1/2',
        size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg',
      )}
    >
      <div
        className={cn(
          'bg-surface border border-line w-full flex flex-col',
          'rounded-t-[20px] sm:rounded-[18px]',
          'shadow-[var(--shadow-pop)]',
          'max-h-[88dvh] sm:max-h-[85dvh]',
          'animate-sheet-up sm:animate-fade-in',
        )}
      >
        {/* Grab handle: a mobile affordance only. */}
        <div className="sm:hidden pt-2.5 pb-1 grid place-items-center shrink-0">
          <div className="h-1 w-9 rounded-full bg-line-strong" />
        </div>

        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 shrink-0">
          <div className="min-w-0">
            <h2 id="sheet-title" className="text-[17px] font-semibold leading-tight">
              {title}
            </h2>
            {description ? <p className="text-[13px] text-ink-2 mt-1">{description}</p> : null}
          </div>
          <IconButton label="Close" size="sm" onClick={onClose} className="-mt-1 -mr-2">
            <X aria-hidden className="size-[18px]" />
          </IconButton>
        </div>

        <div className="px-5 pb-5 overflow-y-auto grow">{children}</div>

        {footer ? (
          <div className="px-5 py-4 border-t border-line bg-surface rounded-b-[18px] shrink-0 pb-safe">
            {footer}
          </div>
        ) : (
          <div className="pb-safe sm:hidden shrink-0" />
        )}
      </div>
    </dialog>
  );
}

/** A confirmation dialog for destructive actions. */
export function ConfirmSheet({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Delete',
  destructive = true,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <p className="text-[15px] text-ink-2 leading-relaxed">{message}</p>
      <div className="flex gap-2 mt-5">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 h-11 rounded-[12px] border border-line bg-surface text-ink font-medium press"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={cn(
            'flex-1 h-11 rounded-[12px] font-medium press disabled:opacity-50',
            destructive ? 'bg-danger text-white' : 'bg-accent text-accent-fg',
          )}
        >
          {loading ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}
