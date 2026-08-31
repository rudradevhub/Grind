'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Flame, Minus, MoonStar, Plus, X } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Bar } from '@/components/ui/Progress';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { GratitudeFields } from '@/components/journal/GratitudeFields';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import {
  formatHabitTarget,
  formatHabitValue,
  isTrackerOnly,
  stepValue,
  type HabitDayState,
} from '@/lib/domain/habits';
import type { StreakResult } from '@/lib/domain/streaks';
import type { ISODate } from '@/lib/types';

/**
 * Owns the single habit sheet for a screen.
 *
 * Tracks which habit is open by *id* rather than holding the state object, so
 * the sheet keeps re-reading live data as the user edits: tapping "+250ml"
 * inside the sheet has to move the number in the sheet itself, which a captured
 * snapshot could not do.
 */
export function useHabitSheet(states: readonly HabitDayState[]) {
  const [openId, setOpenId] = useState<string | null>(null);
  const openState = openId ? (states.find((s) => s.habit.id === openId) ?? null) : null;

  return {
    openState,
    onOpen: (state: HabitDayState) => setOpenId(state.habit.id),
    onClose: () => setOpenId(null),
  };
}

/**
 * The full editor for one habit-day: log a value, mark it kept or broken, or
 * declare a rest day.
 *
 * Rest days are given equal billing with completion on purpose. A habit system
 * that only lets you succeed or fail turns a deliberate recovery day into a
 * broken streak, which is exactly what makes people abandon these apps.
 */
export function HabitValueSheet({
  open,
  onClose,
  state,
  date,
  streak,
}: {
  open: boolean;
  onClose: () => void;
  state: HabitDayState;
  date: ISODate;
  streak?: StreakResult;
}) {
  const actions = useActions();
  const { habit, value, status, progress } = state;
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (open) setDraft(value === null ? '' : String(round(value)));
  }, [open, value]);

  const isQuantity = habit.kind === 'quantity';
  const step = stepValue(habit);
  const current = value ?? 0;
  const derived = Boolean(habit.special_kind);
  const trackerOnly = isTrackerOnly(habit);

  function commit(next: number | null) {
    actions.setHabitValue(habit, date, next);
  }

  function commitDraft() {
    const trimmed = draft.trim();
    if (trimmed === '') {
      commit(null);
      return;
    }
    const parsed = Number(trimmed.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) return;
    commit(parsed);
  }

  const presets = presetsFor(habit.unit, habit.target_value ?? 0, step);

  return (
    <Sheet open={open} onClose={onClose} title={habit.name}>
      <div className="flex items-center gap-3 pb-4 border-b border-line">
        <span className="size-10 rounded-[12px] bg-surface-2 grid place-items-center shrink-0">
          <HabitIcon name={habit.icon} color={habit.color} size={19} />
        </span>
        <div className="min-w-0 grow">
          <p className="text-[14px] tnum">
            {isQuantity ? (
              <>
                <span className="font-semibold">{formatHabitValue(habit, current)}</span>
                <span className="text-ink-3">
                  {' '}
                  {habit.direction === 'at_most' ? 'of' : '/'} {formatHabitTarget(habit)}
                  {habit.direction === 'at_most' ? ' limit' : ''}
                </span>
              </>
            ) : (
              <span className="text-ink-2">{statusLabel(status, habit.kind)}</span>
            )}
          </p>
          {isQuantity ? <Bar value={progress} className="mt-2" tone={habit.direction === 'at_most' ? 'streak' : 'success'} /> : null}
        </div>
        {(streak?.current ?? 0) > 0 ? (
          <span className="shrink-0 inline-flex items-center gap-1 text-[13px] font-medium text-streak tnum">
            <Flame aria-hidden className="size-3.5" />
            {streak?.current}
            <span className="text-ink-3 font-normal">{streak?.unit === 'week' ? 'w' : 'd'}</span>
          </span>
        ) : null}
      </div>

      {derived && !trackerOnly ? (
        <p className="text-[13px] text-ink-2 bg-surface-2 rounded-ctl px-3.5 py-3 mt-4 leading-relaxed">
          This habit fills itself in from your{' '}
          <DerivedLink kind={habit.special_kind} onNavigate={onClose} />. You can still type a
          number here if you tracked it somewhere else — whichever is higher wins.
        </p>
      ) : null}

      {trackerOnly ? (
        <div className="mt-4">
          <GratitudeFields date={date} autoFocusFirst />
          <p className="text-[12.5px] text-ink-3 mt-3 leading-relaxed">
            This one completes itself once all three are written. There is no way to
            tick it without writing them &mdash; that is the point.
          </p>
        </div>
      ) : isQuantity ? (
        <div className="mt-4 space-y-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => commit(Math.max(0, current - step))}
              aria-label={`Subtract ${formatHabitValue(habit, step)}`}
              className="size-12 rounded-[12px] bg-surface-2 grid place-items-center press shrink-0"
            >
              <Minus aria-hidden className="size-5" strokeWidth={2.4} />
            </button>

            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitDraft();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              inputMode="decimal"
              type="text"
              placeholder="0"
              aria-label={`Value for ${habit.name} in ${habit.unit || 'units'}`}
              className="text-center h-12 text-[17px] font-semibold tnum"
            />

            <button
              type="button"
              onClick={() => commit(current + step)}
              aria-label={`Add ${formatHabitValue(habit, step)}`}
              className="size-12 rounded-[12px] bg-surface-2 grid place-items-center press shrink-0"
            >
              <Plus aria-hidden className="size-5" strokeWidth={2.4} />
            </button>
          </div>

          {presets.length > 0 ? (
            <div className="grid grid-cols-4 gap-2">
              {presets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => commit(preset)}
                  className={cn(
                    'h-10 rounded-[10px] text-[13px] font-medium press tnum',
                    Math.abs(current - preset) < 0.001
                      ? 'bg-accent text-accent-fg'
                      : 'bg-surface-2 text-ink-2 hover:text-ink',
                  )}
                >
                  {formatHabitValue(habit, preset)}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => commit(1)}
            className={cn(
              'h-12 rounded-[12px] font-medium press inline-flex items-center justify-center gap-2',
              status === 'done' ? 'bg-success text-white' : 'bg-surface-2 text-ink',
            )}
          >
            <Check aria-hidden className="size-4" strokeWidth={2.6} />
            {habit.kind === 'avoid' ? 'Kept' : 'Done'}
          </button>
          <button
            type="button"
            onClick={() => commit(0)}
            className={cn(
              'h-12 rounded-[12px] font-medium press inline-flex items-center justify-center gap-2',
              status === 'broken' ? 'bg-danger text-white' : 'bg-surface-2 text-ink',
            )}
          >
            <X aria-hidden className="size-4" strokeWidth={2.6} />
            {habit.kind === 'avoid' ? 'Broken' : 'Missed'}
          </button>
        </div>
      )}

      <div className="mt-5 pt-4 border-t border-line flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => actions.setSkipped(habit, date, status !== 'skipped')}
          className={cn(
            'h-10 px-3.5 rounded-[10px] text-[14px] font-medium press inline-flex items-center gap-2',
            status === 'skipped' ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-ink-2',
          )}
        >
          <MoonStar aria-hidden className="size-4" />
          {status === 'skipped' ? 'Rest day on' : 'Rest day'}
        </button>

        {value !== null ? (
          <Button variant="ghost" size="sm" onClick={() => commit(null)}>
            Clear
          </Button>
        ) : null}

        <div className="grow" />

        <Button variant="primary" size="sm" onClick={onClose}>
          Done
        </Button>
      </div>

      <p className="text-[12px] text-ink-3 mt-3 leading-relaxed">
        A rest day is not a miss — it is left out of your streak and your score entirely.
      </p>
    </Sheet>
  );
}

function DerivedLink({ kind, onNavigate }: { kind: string | null; onNavigate: () => void }) {
  const map: Record<string, { href: string; label: string }> = {
    water: { href: '/', label: 'water log' },
    gratitude: { href: '/', label: 'gratitude journal' },
    reading: { href: '/reading', label: 'reading tracker' },
    focus: { href: '/focus', label: 'focus sessions' },
  };
  const target = kind ? map[kind] : undefined;
  if (!target) return <span>tracker</span>;
  return (
    <Link
      href={target.href as never}
      onClick={onNavigate}
      className="text-ink font-medium underline underline-offset-2"
    >
      {target.label}
    </Link>
  );
}

function statusLabel(status: HabitDayState['status'], kind: string): string {
  switch (status) {
    case 'done':
      return kind === 'avoid' ? 'Kept today' : 'Completed';
    case 'broken':
      return kind === 'avoid' ? 'Broken today' : 'Marked as missed';
    case 'skipped':
      return 'Rest day';
    case 'missed':
      return 'Not logged';
    default:
      return 'Not done yet';
  }
}

/** A few sensible jump-to values, derived from the target rather than hard-coded. */
function presetsFor(unit: string | null, target: number, step: number): number[] {
  if (target <= 0) return [];
  if (unit === 'ml') return [500, 1000, 2000, target];
  if (unit === 'min') {
    const quarters = [0.25, 0.5, 0.75, 1].map((f) => Math.round((target * f) / 5) * 5);
    return [...new Set(quarters)].filter((v) => v > 0);
  }
  const quarters = [0.25, 0.5, 0.75, 1].map((f) => Math.round(target * f));
  const unique = [...new Set(quarters)].filter((v) => v > 0);
  return unique.length >= 2 ? unique : [step, target];
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
