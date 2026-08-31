'use client';

import { useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { releaseAllScrollLocks } from '@/lib/scrollLock';

/**
 * The last line of defence against a blank screen.
 *
 * Deliberately shows the error's digest rather than its message: in production
 * Next replaces the message with an opaque digest anyway, and printing raw
 * internals to a user is both unhelpful and a small information leak.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // A crash can happen between a dialog opening and its cleanup running,
    // which would leave the page unscrollable behind this screen.
    releaseAllScrollLocks();
    // Kept as console output on purpose: wiring a third-party error reporter
    // would send this user's data off-device without them agreeing to it.
    console.error('Unhandled application error:', error);
  }, [error]);

  return (
    <div className="min-h-[100dvh] grid place-items-center px-6 text-center">
      <div className="max-w-[28rem]">
        <h1 className="text-[24px] font-semibold tracking-tight">Something broke</h1>
        <p className="text-[15px] text-ink-2 mt-2.5 leading-relaxed">
          Your data is safe — this is a display problem, not a data one. Reloading usually clears it.
        </p>
        <div className="flex gap-2 justify-center mt-6">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 h-11 px-5 rounded-[12px] bg-accent text-accent-fg font-medium press"
          >
            <RefreshCw aria-hidden className="size-4" />
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="h-11 px-5 rounded-[12px] border border-line bg-surface font-medium press"
          >
            Go to today
          </button>
        </div>
        {error.digest ? (
          <p className="text-[12px] text-ink-3 mt-6 font-mono">Reference: {error.digest}</p>
        ) : null}
      </div>
    </div>
  );
}
