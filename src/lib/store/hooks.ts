'use client';

import { useEffect, useMemo, useState } from 'react';
import { useStore } from './DataProvider';
import { buildIndex, valueResolverFor, type DerivedIndex } from '@/lib/domain/derive';
import { activeHabits } from '@/lib/domain/habits';
import { computeStreak, type StreakResult } from '@/lib/domain/streaks';
import { computeGrowth, type GrowthState } from '@/lib/domain/growth';
import { contextFrom, summariseDay, type AnalyticsContext, type DaySummary } from '@/lib/domain/analytics';
import { todayISO } from '@/lib/domain/dates';
import type { ISODate } from '@/lib/types';

/**
 * Today's date, kept live.
 *
 * A phone left open overnight would otherwise still be logging to yesterday. The
 * timer fires on the minute rather than every second, which is precise enough
 * for a date rollover and costs nothing.
 */
export function useToday(): ISODate {
  const [today, setToday] = useState(() => todayISO());

  useEffect(() => {
    const tick = () => {
      const next = todayISO();
      setToday((prev) => (prev === next ? prev : next));
    };
    const timer = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  return today;
}

/**
 * The derived index over the whole dataset.
 *
 * Rebuilt whenever any row changes. That sounds expensive but is a handful of
 * linear passes over a few thousand rows — well under a frame — and it is what
 * lets every screen read consistent numbers without a cache to invalidate.
 */
export function useIndex(): DerivedIndex {
  const { data } = useStore();
  return useMemo(() => buildIndex(data), [data]);
}

export function useAnalyticsContext(): AnalyticsContext {
  const { data } = useStore();
  const today = useToday();
  return useMemo(() => contextFrom(data.profile, today), [data.profile, today]);
}

/** Everything about one day, memoised. */
export function useDaySummary(date: ISODate): DaySummary {
  const { data } = useStore();
  const index = useIndex();
  const ctx = useAnalyticsContext();
  return useMemo(() => summariseDay(data, index, date, ctx), [data, index, date, ctx]);
}

/**
 * Current and best streaks for every active habit, keyed by habit id.
 *
 * Computed once here rather than per row: each habit scans up to 400 days, so
 * fourteen rows each doing it independently on every render would be thousands
 * of redundant passes. Memoised on the dataset, so a single tap recomputes all
 * of them once.
 */
export function useStreaks(): Map<string, StreakResult> {
  const { data } = useStore();
  const index = useIndex();
  const ctx = useAnalyticsContext();

  return useMemo(() => {
    const out = new Map<string, StreakResult>();
    for (const habit of activeHabits(data.habits)) {
      const resolver = valueResolverFor(habit, index);
      out.set(
        habit.id,
        computeStreak(habit, {
          entriesByKey: index.entriesByKey,
          allEntries: data.habitEntries,
          today: ctx.today,
          weekStartsOn: ctx.weekStartsOn,
          ...(resolver ? { valueFor: resolver } : {}),
        }),
      );
    }
    return out;
  }, [data.habits, data.habitEntries, index, ctx]);
}

/** The grove's current state. Cheap: one pass over focus sessions. */
export function useGrowth(): GrowthState {
  const { data } = useStore();
  const today = useToday();
  return useMemo(() => computeGrowth(data, today), [data, today]);
}

/** Convenience: the user's first name, or a neutral fallback. */
export function useDisplayName(): string {
  const { data, email } = useStore();
  const raw = data.profile?.display_name?.trim();
  if (raw) return raw.split(/\s+/)[0] ?? raw;
  if (email) return email.split('@')[0] ?? 'there';
  return 'there';
}
