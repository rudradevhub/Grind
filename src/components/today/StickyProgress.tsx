'use client';

import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { Bar } from '@/components/ui/Progress';

/** Keeps today's progress in view on a phone once the header scrolls away. */
export function StickyProgress({
  watch,
  done,
  expected,
  score,
}: {
  watch: RefObject<HTMLElement | null>;
  done: number;
  expected: number;
  score: number;
}) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const el = watch.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      setShow(Boolean(entry && !entry.isIntersecting && entry.boundingClientRect.top < 0));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [watch]);

  if (!show || expected === 0) return null;

  return (
    <div
      aria-hidden
      className="md:hidden fixed top-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-xl border-b border-line pt-safe animate-fade-in"
    >
      <div className="flex items-center gap-3 px-4 h-11">
        <span className="text-[13px] font-semibold tnum w-10">{score}%</span>
        <Bar value={score / 100} tone="success" className="grow" />
        <span className="text-[12.5px] text-ink-3 tnum">
          {done}/{expected}
        </span>
      </div>
    </div>
  );
}
