'use client';

import { useEffect, useRef } from 'react';
import { useStore } from '@/lib/store/DataProvider';
import { dueReminders } from '@/lib/domain/reminders';
import { notify } from '@/lib/notify';
import { todayISO, toLocalTime } from '@/lib/domain/dates';

const KEY = 'grind.notified';

/**
 * Sends habit reminders while the app is open or in the background tab list.
 * Each habit reminds at most once a day, even across reloads.
 */
export function useReminders(): void {
  const { data } = useStore();
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    const check = () => {
      const today = todayISO();
      let sent: { date: string; ids: string[] } = { date: today, ids: [] };
      try {
        const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as typeof sent | null;
        if (stored?.date === today) sent = stored;
      } catch {
        /* start fresh */
      }
      const due = dueReminders(dataRef.current, today, toLocalTime()).filter((h) => !sent.ids.includes(h.id));
      if (due.length === 0) return;
      for (const habit of due) {
        void notify(habit.name, 'Still open today.', `grind-${habit.id}`);
        sent.ids.push(habit.id);
      }
      try {
        localStorage.setItem(KEY, JSON.stringify(sent));
      } catch {
        /* a repeat reminder is harmless */
      }
    };
    check();
    const timer = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
}
