/**
 * Which habit reminders are due right now.
 *
 * A reminder is due from its set time for one hour: opening the app at night
 * should not replay every reminder from the morning.
 */

import type { Dataset, Habit, ISODate } from '@/lib/types';
import { buildIndex, derivedTotalsFor } from './derive';
import { evaluateDay } from './habits';

const WINDOW_MINUTES = 60;

function minutes(time: string): number {
  const [h = '0', m = '0'] = time.split(':');
  return Number(h) * 60 + Number(m);
}

export function dueReminders(data: Dataset, today: ISODate, now: string): Habit[] {
  const candidates = data.habits.filter((h) => {
    if (!h.reminder_on || !h.reminder_time || h.is_archived || h.is_paused) return false;
    const late = minutes(now) - minutes(h.reminder_time);
    return late >= 0 && late < WINDOW_MINUTES;
  });
  if (candidates.length === 0) return [];

  const index = buildIndex(data);
  const states = evaluateDay(data.habits, index.entriesByKey, today, {
    today,
    allEntries: data.habitEntries,
    weekStartsOn: data.profile?.week_starts_on ?? 1,
    vacationUntil: data.profile?.vacation_until ?? null,
    derived: derivedTotalsFor(index, today),
  });
  const open = new Set(
    states.filter((s) => s.status === 'pending' || s.status === 'partial').map((s) => s.habit.id),
  );
  return candidates.filter((h) => open.has(h.id));
}
