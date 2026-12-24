'use client';

import { useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronRight, ListTodo, Repeat2 } from 'lucide-react';
import { Card, SectionTitle } from '@/components/ui/Card';
import { Ring } from '@/components/ui/Progress';
import { EmptyState, Skeleton } from '@/components/ui/Bits';
import { Button } from '@/components/ui/Button';
import { HabitRow } from '@/components/habits/HabitRow';
import { HabitValueSheet, useHabitSheet } from '@/components/habits/HabitValueSheet';
import { WaterCard } from '@/components/water/WaterCard';
import { JournalCard } from '@/components/journal/JournalCard';
import { TaskRow } from '@/components/tasks/TaskRow';
import { useStore } from '@/lib/store/DataProvider';
import { useDaySummary, useDisplayName, useGrowth, useStreaks, useToday } from '@/lib/store/hooks';
import { TreeMark } from '@/components/growth/Tree';
import { WeekStrip } from '@/components/today/WeekStrip';
import { BackupNudge } from '@/components/today/BackupNudge';
import { StickyProgress } from '@/components/today/StickyProgress';
import { encouragementFor } from '@/lib/domain/score';
import { formatLongDate, partOfDay } from '@/lib/domain/dates';
import { todayTasks } from '@/lib/domain/tasks';

/**
 * The dashboard.
 *
 * The hierarchy is fixed and shallow on purpose: greeting, one number, the
 * habits, then everything else. Nothing above the habit list is interactive
 * except the score itself, so the first thing a thumb lands on is the thing the
 * user opened the app to do.
 */
export function TodayScreen() {
  const { data, loading } = useStore();
  const today = useToday();
  const name = useDisplayName();
  const summary = useDaySummary(today);
  const streaks = useStreaks();
  const growth = useGrowth();
  const params = useSearchParams();

  const journalRef = useRef<HTMLDivElement>(null);
  const waterRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  // Quick-add can deep-link straight to a section.
  const focusTarget = params.get('focus');
  useEffect(() => {
    if (!focusTarget) return;
    const target = focusTarget === 'journal' ? journalRef.current : focusTarget === 'water' ? waterRef.current : null;
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusTarget]);

  const greeting = useMemo(() => {
    const part = partOfDay();
    return part === 'morning' ? 'Good morning' : part === 'afternoon' ? 'Good afternoon' : 'Good evening';
  }, []);

  const waterHabit = data.habits.find((h) => h.special_kind === 'water' && !h.is_archived);
  const habitStates = summary.states.filter((s) => s.habit.special_kind !== 'water');
  const sheet = useHabitSheet(summary.states);
  const openTasks = useMemo(() => todayTasks(data.tasks, today), [data.tasks, today]);
  const showScore = data.profile?.show_daily_score !== false;

  if (loading) return <TodaySkeleton />;

  const remaining = summary.states.filter((s) => s.countsToday && s.status !== 'done').length;

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      {/* ---- Header ---------------------------------------------------- */}
      <header ref={headerRef} className="mb-5 sm:mb-6">
        <p className="text-[13px] text-ink-3">{formatLongDate(today)}</p>
        <h1 className="text-[26px] sm:text-[32px] font-semibold tracking-tight mt-0.5">
          {greeting}, {name}
        </h1>
      </header>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-7 lg:items-start">
        <div className="min-w-0 space-y-6">
          <WeekStrip />
          <BackupNudge />

          {/* ---- Score ------------------------------------------------- */}
          {showScore ? (
            <Card className="p-4 sm:p-5">
              <div className="flex items-center gap-5">
                <Ring
                  value={summary.score.overall / 100}
                  size={92}
                  stroke={9}
                  label={summary.score.empty ? '—' : `${summary.score.overall}%`}
                  tone={summary.score.overall >= 80 ? 'success' : 'accent'}
                />
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold">Today&rsquo;s progress</h2>
                  <p className="text-[13.5px] text-ink-2 mt-1 leading-relaxed">
                    {encouragementFor(summary.score, partOfDay())}
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5 text-[12.5px] text-ink-3 tnum">
                    {summary.score.components.map((c) => (
                      <span key={c.key}>
                        {c.label} {Math.round(c.value * 100)}%
                      </span>
                    ))}
                  </div>
                </div>

                {/* The grove, quietly present. Tapping it goes to Focus. */}
                {growth.totalMinutes > 0 ? (
                  <Link
                    href="/focus"
                    aria-label={`Your grove: ${growth.stage.name}. Go to Focus.`}
                    className="hidden sm:grid place-items-center shrink-0 ml-auto rounded-[12px] p-1.5 hover:bg-surface-2 transition-colors"
                  >
                    <TreeMark growth={growth} size={56} />
                    <span className="text-[10.5px] text-ink-3 mt-0.5">{growth.stage.name}</span>
                  </Link>
                ) : null}
              </div>
            </Card>
          ) : null}

          {/* ---- Habits ------------------------------------------------ */}
          <section aria-labelledby="habits-heading">
            <SectionTitle
              action={
                remaining > 0 ? (
                  <span className="text-[12px] text-ink-3 tnum">{remaining} left</span>
                ) : summary.score.expected > 0 ? (
                  <span className="text-[12px] text-success font-medium">All done</span>
                ) : null
              }
            >
              <span id="habits-heading">Habits</span>
            </SectionTitle>

            <Card className="overflow-hidden">
              {habitStates.length === 0 ? (
                <EmptyState
                  icon={<Repeat2 aria-hidden className="size-5" />}
                  title="No habits yet"
                  message="Add the few things you want to do every day. You can change them any time."
                  action={
                    <Link href="/habits">
                      <Button variant="primary">Add habits</Button>
                    </Link>
                  }
                />
              ) : (
                habitStates.map((state) => (
                  <HabitRow
                    key={state.habit.id}
                    state={state}
                    date={today}
                    streak={streaks.get(state.habit.id)}
                    onOpen={sheet.onOpen}
                  />
                ))
              )}
            </Card>
          </section>

          {/* ---- Water (mobile position: right after habits) ----------- */}
          {waterHabit ? (
            <section ref={waterRef} aria-label="Water" className="lg:hidden scroll-mt-20">
              <WaterCard habit={waterHabit} date={today} total={summary.water} today={today} />
            </section>
          ) : null}

          {/* ---- Tasks ------------------------------------------------- */}
          <section aria-labelledby="tasks-heading">
            <SectionTitle
              action={
                <Link href="/tasks" className="text-[12px] text-ink-2 hover:text-ink inline-flex items-center gap-0.5">
                  All tasks
                  <ChevronRight aria-hidden className="size-3.5" />
                </Link>
              }
            >
              <span id="tasks-heading">Today&rsquo;s tasks</span>
            </SectionTitle>

            <Card className="overflow-hidden">
              {openTasks.length === 0 ? (
                <EmptyState
                  icon={<ListTodo aria-hidden className="size-5" />}
                  title="Nothing due today"
                  message="Anything you add with today's date will show up here."
                />
              ) : (
                openTasks.slice(0, 6).map((task) => <TaskRow key={task.id} task={task} today={today} showCategory />)
              )}
              {openTasks.length > 6 ? (
                <Link
                  href="/tasks"
                  className="block px-4 py-3 text-[13px] text-ink-2 hover:text-ink border-t border-line"
                >
                  {openTasks.length - 6} more…
                </Link>
              ) : null}
            </Card>
          </section>

          {/* ---- Journal ----------------------------------------------- */}
          <section ref={journalRef} aria-label="Journal" className="scroll-mt-20 lg:hidden">
            <SectionTitle>Journal</SectionTitle>
            <JournalCard date={today} />
          </section>
        </div>

        {/* ---- Desktop right rail ------------------------------------- */}
        <aside className="hidden lg:block space-y-6 sticky top-6">
          {waterHabit ? (
            <WaterCard habit={waterHabit} date={today} total={summary.water} today={today} />
          ) : null}
          <div>
            <SectionTitle>Journal</SectionTitle>
            <JournalCard date={today} />
          </div>
        </aside>
      </div>

      <div className="h-8" />

      <StickyProgress
        watch={headerRef}
        done={summary.score.completed}
        expected={summary.score.expected}
        score={summary.score.overall}
      />

      {sheet.openState ? (
        <HabitValueSheet
          open
          onClose={sheet.onClose}
          state={sheet.openState}
          date={today}
          {...(streaks.get(sheet.openState.habit.id)
            ? { streak: streaks.get(sheet.openState.habit.id)! }
            : {})}
        />
      ) : null}
    </div>
  );
}

function TodaySkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8" aria-busy>
      <Skeleton className="h-3.5 w-32" />
      <Skeleton className="h-8 w-56 mt-2.5" />
      <Skeleton className="h-[132px] w-full mt-6 rounded-card" />
      <Skeleton className="h-3 w-20 mt-7" />
      <Skeleton className="h-[300px] w-full mt-3 rounded-card" />
      <span className="sr-only">Loading your day…</span>
    </div>
  );
}
