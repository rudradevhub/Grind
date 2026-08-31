'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface Toast {
  id: string;
  message: string;
  tone: 'default' | 'success' | 'error';
  action?: { label: string; onClick: () => void };
}

interface ToastApi {
  show: (message: string, options?: { tone?: Toast['tone']; action?: Toast['action']; duration?: number }) => void;
  error: (message: string, action?: Toast['action']) => void;
  success: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

const DEFAULT_DURATION = 3200;
const ERROR_DURATION = 6000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const show = useCallback<ToastApi['show']>(
    (message, options) => {
      const id = Math.random().toString(36).slice(2);
      const tone = options?.tone ?? 'default';
      const toast: Toast = { id, message, tone, ...(options?.action ? { action: options.action } : {}) };
      // Cap the stack: three is the most that can be read before they expire.
      setToasts((prev) => [...prev.slice(-2), toast]);
      const duration = options?.duration ?? (tone === 'error' ? ERROR_DURATION : DEFAULT_DURATION);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), duration),
      );
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      show,
      error: (message, action) => show(message, { tone: 'error', ...(action ? { action } : {}) }),
      success: (message) => show(message, { tone: 'success' }),
    }),
    [show],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
      map.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/*
        Anchored above the mobile bottom nav so a toast never covers the tab bar,
        and centred as a narrow column on desktop. `pointer-events-none` on the
        stack keeps toasts from blocking clicks on whatever is underneath.
      */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className={cn(
          'fixed z-[60] pointer-events-none flex flex-col gap-2 items-center',
          'left-1/2 -translate-x-1/2 w-[min(26rem,calc(100vw-2rem))]',
          'bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom,0px)+12px)]',
          'md:bottom-6',
        )}
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto w-full flex items-center gap-3 animate-fade-up',
              'px-4 py-3 rounded-[14px] border shadow-[var(--shadow-pop)]',
              'text-[14px] leading-snug',
              toast.tone === 'error'
                ? 'bg-danger text-white border-transparent'
                : 'bg-surface text-ink border-line',
            )}
          >
            <span className="grow min-w-0">{toast.message}</span>
            {toast.action ? (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick();
                  dismiss(toast.id);
                }}
                className={cn(
                  'shrink-0 font-medium underline underline-offset-2',
                  toast.tone === 'error' ? 'text-white' : 'text-ink',
                )}
              >
                {toast.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
