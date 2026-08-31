'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronUp,
  Flame,
  Pencil,
  Plus,
  Repeat2,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState, Segmented } from '@/components/ui/Bits';
import { MiniBars } from '@/components/ui/Progress';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { HabitEditor } from '@/components/habits/HabitEditor';
import { HabitLibrary } from '@/components/habits/HabitLibrary';
import { useStore } from '@/lib/store/DataProvider';
import { useActions } from '@/lib/store/actions';
import { useAnalyticsContext, useIndex, useStreaks, useToday } from '@/lib/store/hooks';
import { activeHabits, consistencyLabel, formatHabitTarget } from '@/lib/domain/habits';
import { habitStats } from '@/lib/domain/analytics';
import { addDays, formatShortDate } from '@/lib/domain/dates';
import { reorder } from '@/lib/domain/tasks';
import type { Habit } from '@/lib/types';

type Tab = 'active' | 'archived';

/**
 * Habit management.
 *
 * Reordering is done with explicit up/down buttons rather than drag. On a phone,
 * drag competes with page scroll and is genuinely hard to hit; two buttons are
 * unglamorous but they work with a thumb, with a keyboard, and with a screen
 * reader, which drag does not.
 */
export function HabitsScreen() {
  const { data } = useStore();
  const actions = useActions();
  const index = useIndex();
  const ctx = useAnalyticsContext();
  const today = useToday();
  const streaks = useStreaks();
  const params = useSearchParams();

  const [tab, setTab] = useState<Tab>('active');
  const [editorOpen, setEditorOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);

  // Quick-add deep link (?new=1).
  //
  // Keyed on the serialised query string, not on the params object.
  // useSearchParams() hands back a fresh object on every render, so depending on
  // it directly would re-run this effect continuously and pop the editor open
  // again every time the user closed it.
  const search = params.toString();
  useEffect(() => {
    if (new URLSearchParams(search).get('new') === '1') setLibraryOpen(true);
  }, [search]);

  const active = useMemo(() => activeHabits(data.habits), [data.habits]);
  const archived = useMemo(
    () => data.habits.filter((h) => h.is_archived).sort((a, b) => a.name.localeCompare(b.name)),
    [data.habits],
  );

  const stats = useMemo(() => {
    const from = addDays(today, -29);
    return new Map(active.map((h) => [h.id, habitStats(h, data, index, from, today, ctx)]));
  }, [active, data, index, today, ctx]);

  function move(habitId: string, direction: -1 | 1) {
    const from = active.findIndex((h) => h.id === habitId);
    const to = from + direction;
    if (from === -1 || to < 0 || to >= active.length) return;
    actions.reorderHabits(reorder(active, from, to));
  }

  // The library is the default path; the blank form is one tap further in.
  function openNew() {
    setLibraryOpen(true);
  }

  function openCustom() {
    setEditing(null);
    setEditorOpen(true);
  }

  function openEdit(habit: Habit) {
    setEditing(habit);
    setEditorOpen(true);
  }

  const list = tab === 'active' ? active : archived;

  return (
    <div className="mx-auto w-full max-w-[860px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      <PageHeader
        title="Habits"
        subtitle={`${active.length} active${archived.length > 0 ? ` · ${archived.length} archived` : ''}`}
        action={
          <Button variant="primary" onClick={openNew} className="hidden sm:inline-flex">
            <Plus aria-hidden className="size-4" strokeWidth={2.4} />
            New habit
          </Button>
        }
      />

      {archived.length > 0 ? (
        <Segmented
          label="Show"
          value={tab}
          onChange={setTab}
          className="mb-4"
          options={[
            { value: 'active', label: 'Active' },
            { value: 'archived', label: 'Archived' },
          ]}
        />
      ) : null}

      <Card className="overflow-hidden">
        {list.length === 0 ? (
          <EmptyState
            icon={<Repeat2 aria-hidden className="size-5" />}
            title={tab === 'active' ? 'No habits yet' : 'Nothing archived'}
            message={
              tab === 'active'
                ? 'Start with two or three. You can always add more once they stick.'
                : 'Archived habits keep their history but stay off your dashboard.'
            }
            action={
              tab === 'active' ? (
                <Button variant="primary" onClick={openNew}>
                  Add your first habit
                </Button>
              ) : undefined
            }
          />
        ) : (
          list.map((habit, i) => {
            const stat = stats.get(habit.id);
            const streak = streaks.get(habit.id);
            return (
              <div
                key={habit.id}
                className="flex items-center gap-3 px-3 py-3 border-b border-line last:border-b-0"
              >
                <span className="shrink-0 size-9 rounded-[10px] bg-surface-2 grid place-items-center">
                  <HabitIcon name={habit.icon} color={habit.color} size={17} />
                </span>

                <button
                  type="button"
                  onClick={() => openEdit(habit)}
                  className="min-w-0 grow text-left"
                  aria-label={`Edit ${habit.name}`}
                >
                  <span className="flex items-center gap-2 flex-wrap">
                    <span className="text-[15px] leading-tight">{habit.name}</span>
                    {habit.is_paused ? <Badge>Paused</Badge> : null}
                    {(streak?.current ?? 0) >= 2 ? (
                      <Badge tone="streak">
                        <Flame aria-hidden className="size-3" />
                        {streak?.current}
                        {streak?.unit === 'week' ? 'w' : 'd'}
                      </Badge>
                    ) : null}
                  </span>
                  <span className="block text-[12.5px] text-ink-3 mt-0.5 truncate">
                    {describe(habit)}
                    {stat && stat.completed + stat.missed > 0
                      ? ` · ${Math.round(stat.month * 100)}% this month · ${consistencyLabel(stat.month)}`
                      : ''}
                  </span>
                </button>

                {stat && tab === 'active' ? (
                  <MiniBars
                    className="hidden sm:flex w-[104px] shrink-0"
                    values={stat.states.slice(-14).map((s) =>
                      s.status === 'skipped' || s.status === 'pending' ? null : s.progress,
                    )}
                    labels={stat.states.slice(-14).map((s) => `${formatShortDate(s.date)}: ${s.status}`)}
                  />
                ) : null}

                <div className="flex items-center gap-0.5 shrink-0">
                  {tab === 'active' ? (
                    <>
                      <div className="hidden sm:flex flex-col">
                        <button
                          type="button"
                          onClick={() => move(habit.id, -1)}
                          disabled={i === 0}
                          aria-label={`Move ${habit.name} up`}
                          className="size-6 grid place-items-center text-ink-3 hover:text-ink disabled:opacity-25 disabled:hover:text-ink-3"
                        >
                          <ChevronUp aria-hidden className="size-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => move(habit.id, 1)}
                          disabled={i === list.length - 1}
                          aria-label={`Move ${habit.name} down`}
                          className="size-6 grid place-items-center text-ink-3 hover:text-ink disabled:opacity-25 disabled:hover:text-ink-3"
                        >
                          <ChevronDown aria-hidden className="size-4" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => actions.archiveHabit(habit, true)}
                        aria-label={`Archive ${habit.name}`}
                        title="Archive"
                        className="size-9 rounded-full grid place-items-center text-ink-3 hover:text-ink hover:bg-surface-2 press"
                      >
                        <Archive aria-hidden className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(habit)}
                        aria-label={`Edit ${habit.name}`}
                        className="size-9 rounded-full grid place-items-center text-ink-3 hover:text-ink hover:bg-surface-2 press"
                      >
                        <Pencil aria-hidden className="size-4" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => actions.archiveHabit(habit, false)}
                      aria-label={`Restore ${habit.name}`}
                      className="h-9 px-3 rounded-[10px] text-[13px] font-medium text-ink-2 hover:text-ink hover:bg-surface-2 press inline-flex items-center gap-1.5"
                    >
                      <ArchiveRestore aria-hidden className="size-4" />
                      Restore
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </Card>

      {/* Mobile: a full-width add button rather than competing with the FAB. */}
      <Button variant="secondary" size="lg" block onClick={openNew} className="mt-4 sm:hidden">
        <Plus aria-hidden className="size-4" strokeWidth={2.4} />
        New habit
      </Button>

      <p className="text-[12.5px] text-ink-3 mt-5 leading-relaxed">
        Archiving keeps a habit&rsquo;s history for your analytics but removes it from today.
        Pausing keeps it on the list but leaves it out of your score.
      </p>

      <div className="h-8" />

      <HabitLibrary open={libraryOpen} onClose={() => setLibraryOpen(false)} onCustom={openCustom} />
      <HabitEditor open={editorOpen} onClose={() => setEditorOpen(false)} habit={editing} />
    </div>
  );
}

function describe(habit: Habit): string {
  const parts: string[] = [];

  if (habit.kind === 'quantity') {
    parts.push(`${habit.direction === 'at_most' ? 'Under' : 'At least'} ${formatHabitTarget(habit)}`);
  } else if (habit.kind === 'avoid') {
    parts.push('Avoid');
  } else {
    parts.push('Do it');
  }

  if (habit.schedule === 'weekly') parts.push(`${habit.weekly_target}× a week`);
  else if (habit.schedule === 'days_of_week') parts.push(`${habit.days_of_week.length} days a week`);
  else parts.push('Daily');

  return parts.join(' · ');
}
