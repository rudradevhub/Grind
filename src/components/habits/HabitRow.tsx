'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Flame, Minus, Plus, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { formatHabitValue, formatProgressPair, stepValue, weeklyProgress, type HabitDayState } from '@/lib/domain/habits';
import type { StreakResult } from '@/lib/domain/streaks';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import type { ISODate } from '@/lib/types';

/**
 * One habit on one day.
 *
 * The whole row is the target for binary and avoid habits, so completing "Pray"
 * is a single tap anywhere along it — the brief's hardest UX requirement. Habits
 * with a number get a compact stepper instead, because tapping a row cannot
 * express "add 250ml", and a long-press or the value pill opens the full editor.
 */
export function HabitRow({
  state,
  date,
  streak,
  readOnly = false,
  onOpen,
}: {
  state: HabitDayState;
  date: ISODate;
  streak?: StreakResult | undefined;
  readOnly?: boolean;
  /**
   * Opens the detail sheet. The sheet is owned by the screen, not the row:
   * rendering one <dialog> per habit meant fourteen modals in the DOM at once,
   * which is both wasteful on a phone and the reason several scroll locks could
   * end up fighting each other.
   */
  onOpen: (state: HabitDayState) => void;
}) {
  const actions = useActions();
  const { data } = useStore();
  const [justCompleted, setJustCompleted] = useState(false);
  const previousStatus = useRef(state.status);
  const setSheetOpen = () => onOpen(state);

  const { habit, status, value } = state;
  const isQuantity = habit.kind === 'quantity';
  const done = status === 'done';
  const broken = status === 'broken';
  const skipped = status === 'skipped' && state.scheduled;

  // A small pop the moment a habit is completed. Purely a reward, and it is
  // suppressed by prefers-reduced-motion at the CSS layer.
  useEffect(() => {
    if (previousStatus.current !== 'done' && status === 'done') {
      setJustCompleted(true);
      const timer = setTimeout(() => setJustCompleted(false), 320);
      previousStatus.current = status;
      return () => clearTimeout(timer);
    }
    previousStatus.current = status;
    return undefined;
  }, [status]);

  const weekly =
    habit.schedule === 'weekly'
      ? weeklyProgress(habit, date, data.habitEntries, data.profile?.week_starts_on ?? 1)
      : null;

  function subtitle(): string {
    if (skipped) return 'Rest day';
    if (weekly) return `${weekly.done} of ${weekly.target} this week`;
    if (isQuantity) {
      const pair = formatProgressPair(habit, value);
      return habit.direction === 'at_most' ? `${pair} limit` : pair;
    }
    if (broken) return 'Broken today';
    // Only claim an avoid habit is kept once it actually has been. Saying "kept
    // clean" on an untouched row reads as a result when it is really a blank.
    if (habit.kind === 'avoid') return done ? 'Kept clean' : '';
    return '';
  }

  const showStreak = (streak?.current ?? 0) >= 2 && !skipped;

  return (
    <div
        className={cn(
          'group relative flex items-center gap-3 pl-3.5 pr-2 py-2.5 min-h-[60px]',
          'border-b border-line last:border-b-0',
          'transition-colors duration-[160ms]',
          skipped && 'opacity-55',
        )}
      >
        {/* Primary tap target: the whole row for simple habits. */}
        <button
          type="button"
          disabled={readOnly}
          onClick={() => (isQuantity ? setSheetOpen() : actions.toggleHabit(habit, date, done))}
          onContextMenu={(e) => {
            e.preventDefault();
            setSheetOpen();
          }}
          className="absolute inset-0 rounded-[10px] disabled:cursor-default"
          aria-label={
            isQuantity
              ? `${habit.name}, ${subtitle()}. Open to log a value.`
              : `${habit.name}. ${done ? 'Completed' : 'Not done'}. Tap to ${done ? 'undo' : 'complete'}.`
          }
        />

        <span
          className={cn(
            'relative shrink-0 size-9 rounded-[10px] grid place-items-center pointer-events-none',
            done ? 'bg-success-soft' : broken ? 'bg-danger-soft' : 'bg-surface-2',
          )}
        >
          <HabitIcon name={habit.icon} color={habit.color} size={17} />
        </span>

        <span className="relative min-w-0 grow pointer-events-none">
          <span className="flex items-center gap-1.5">
            <span
              className={cn(
                'text-[15px] leading-tight truncate',
                done && 'text-ink-2 line-through decoration-ink-3/50',
              )}
            >
              {habit.name}
            </span>
            {showStreak ? (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-streak shrink-0 tnum">
                <Flame aria-hidden className="size-3" />
                {streak?.current}
              </span>
            ) : null}
          </span>
          {subtitle() ? (
            <span className="block text-[12.5px] text-ink-3 truncate mt-0.5 tnum">{subtitle()}</span>
          ) : null}
        </span>

        {/* Controls sit above the row-wide button. */}
        <span className="relative flex items-center gap-1.5 shrink-0">
          {isQuantity && !readOnly && habit.direction === 'at_least' ? (
            <QuickStep habit={habit} date={date} value={value} />
          ) : null}

          <button
            type="button"
            disabled={readOnly}
            onClick={() => (isQuantity ? setSheetOpen() : actions.toggleHabit(habit, date, done))}
            aria-label={done ? `Mark ${habit.name} as not done` : `Complete ${habit.name}`}
            aria-pressed={done}
            className={cn(
              'size-11 rounded-full grid place-items-center press shrink-0',
              'transition-colors duration-[160ms]',
              justCompleted && 'animate-pop',
            )}
          >
            <span
              className={cn(
                'size-[26px] rounded-full grid place-items-center border-2 transition-colors duration-[160ms]',
                done
                  ? 'bg-success border-success text-white'
                  : broken
                    ? 'bg-danger border-danger text-white'
                    : 'border-line-strong text-transparent',
              )}
            >
              {broken ? (
                <X aria-hidden className="size-3.5" strokeWidth={3} />
              ) : (
                <Check
                  aria-hidden
                  className={cn('size-3.5 transition-opacity', done ? 'opacity-100' : 'opacity-0')}
                  strokeWidth={3.2}
                />
              )}
            </span>
          </button>
        </span>
    </div>
  );
}

/** A one-tap increment for at_least quantity habits: "+250" on the water row. */
function QuickStep({
  habit,
  date,
  value,
}: {
  habit: HabitDayState['habit'];
  date: ISODate;
  value: number | null;
}) {
  const actions = useActions();
  const step = stepValue(habit);
  const current = value ?? 0;

  return (
    <span className="flex items-center gap-1">
      {current > 0 ? (
        <button
          type="button"
          onClick={() => actions.setHabitValue(habit, date, Math.max(0, current - step))}
          aria-label={`Subtract ${formatHabitValue(habit, step)} from ${habit.name}`}
          className="size-8 rounded-full grid place-items-center text-ink-3 hover:text-ink hover:bg-surface-2 press"
        >
          <Minus aria-hidden className="size-4" strokeWidth={2.5} />
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => actions.setHabitValue(habit, date, current + step)}
        aria-label={`Add ${formatHabitValue(habit, step)} to ${habit.name}`}
        className="size-8 rounded-full grid place-items-center bg-surface-2 text-ink-2 hover:text-ink press"
      >
        <Plus aria-hidden className="size-4" strokeWidth={2.5} />
      </button>
    </span>
  );
}
