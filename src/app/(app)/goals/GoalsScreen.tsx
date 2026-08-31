'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Target, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Bar } from '@/components/ui/Progress';
import { Badge, EmptyState } from '@/components/ui/Bits';
import { Sheet, ConfirmSheet } from '@/components/ui/Sheet';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { cn } from '@/lib/cn';
import { useStore } from '@/lib/store/DataProvider';
import { useActions } from '@/lib/store/actions';
import { useAnalyticsContext, useIndex, useToday } from '@/lib/store/hooks';
import { habitStats } from '@/lib/domain/analytics';
import { addDays, daysBetween, formatShortDate } from '@/lib/domain/dates';
import { activeHabits } from '@/lib/domain/habits';
import type { Goal } from '@/lib/types';

/**
 * Goals.
 *
 * A goal is a *view* over habits and tasks that already exist, not a container
 * that owns them. That is the difference between a light organising layer and a
 * project-management tool, and it is why linking is optional everywhere and
 * nothing breaks if a user never opens this page.
 */
export function GoalsScreen() {
  const { data } = useStore();
  const actions = useActions();
  const index = useIndex();
  const ctx = useAnalyticsContext();
  const today = useToday();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [linking, setLinking] = useState<Goal | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Goal | null>(null);

  const goals = useMemo(
    () =>
      data.goals
        .filter((g) => g.status !== 'archived')
        .sort((a, b) => a.sort_order - b.sort_order),
    [data.goals],
  );

  const from = addDays(today, -29);

  return (
    <div className="mx-auto w-full max-w-[860px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      <PageHeader
        title="Goals"
        subtitle="The bigger things your habits and tasks add up to."
        action={
          <Button
            variant="primary"
            className="hidden sm:inline-flex"
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            <Plus aria-hidden className="size-4" strokeWidth={2.4} />
            New goal
          </Button>
        }
      />

      {goals.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Target aria-hidden className="size-5" />}
            title="No goals yet"
            message="Goals are optional. They group habits and tasks so you can see whether the day-to-day is actually moving something bigger."
            action={
              <Button
                variant="primary"
                onClick={() => {
                  setEditing(null);
                  setEditorOpen(true);
                }}
              >
                Create a goal
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {goals.map((goal) => {
            const links = data.goalLinks.filter((l) => l.goal_id === goal.id);
            const linkedHabits = links
              .map((l) => data.habits.find((h) => h.id === l.habit_id))
              .filter((h): h is NonNullable<typeof h> => h !== undefined && !h.is_archived);
            const linkedTasks = links
              .map((l) => data.tasks.find((t) => t.id === l.task_id))
              .filter((t): t is NonNullable<typeof t> => Boolean(t));

            const habitRates = linkedHabits.map(
              (h) => habitStats(h, data, index, from, today, ctx).rate,
            );
            const tasksDone = linkedTasks.filter((t) => t.completed_at !== null).length;

            // Habits contribute their 30-day consistency, tasks their completion
            // share. Averaged so neither dominates a goal that has both.
            const parts: number[] = [];
            if (habitRates.length > 0) parts.push(habitRates.reduce((a, b) => a + b, 0) / habitRates.length);
            if (linkedTasks.length > 0) parts.push(tasksDone / linkedTasks.length);
            const progress = parts.length > 0 ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;

            const daysLeft = goal.deadline ? daysBetween(today, goal.deadline) : null;
            const done = goal.status === 'done';

            return (
              <Card key={goal.id} className="p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(goal);
                      setEditorOpen(true);
                    }}
                    className="min-w-0 text-left grow"
                  >
                    <span className="flex items-center gap-2 flex-wrap">
                      <span className={cn('text-[17px] font-semibold', done && 'line-through text-ink-2')}>
                        {goal.name}
                      </span>
                      {done ? <Badge tone="success">Done</Badge> : null}
                      {daysLeft !== null && !done ? (
                        <Badge tone={daysLeft < 0 ? 'danger' : daysLeft <= 7 ? 'streak' : 'neutral'}>
                          {daysLeft < 0
                            ? `${Math.abs(daysLeft)}d overdue`
                            : daysLeft === 0
                              ? 'Due today'
                              : `${daysLeft}d left`}
                        </Badge>
                      ) : null}
                    </span>
                    {goal.description ? (
                      <p className="text-[13.5px] text-ink-2 mt-1 leading-relaxed">{goal.description}</p>
                    ) : null}
                  </button>

                  <button
                    type="button"
                    onClick={() => actions.updateGoal(goal, { status: done ? 'active' : 'done' })}
                    aria-label={done ? `Reopen ${goal.name}` : `Mark ${goal.name} complete`}
                    className={cn(
                      'size-9 rounded-full grid place-items-center press shrink-0 border-2',
                      done ? 'bg-success border-success text-white' : 'border-line-strong text-transparent hover:border-ink',
                    )}
                  >
                    <Check aria-hidden className="size-4" strokeWidth={3} />
                  </button>
                </div>

                {linkedHabits.length + linkedTasks.length > 0 ? (
                  <>
                    <div className="flex items-baseline justify-between mt-4 mb-1.5 text-[13px] tnum">
                      <span className="text-ink-2">Progress</span>
                      <span className="font-semibold">{Math.round(progress * 100)}%</span>
                    </div>
                    <Bar value={progress} tone="success" />

                    <div className="flex flex-wrap gap-1.5 mt-3.5">
                      {linkedHabits.map((habit) => {
                        const link = links.find((l) => l.habit_id === habit.id);
                        return (
                          <span
                            key={habit.id}
                            className="inline-flex items-center gap-1.5 h-8 pl-2 pr-1 rounded-full bg-surface-2 text-[13px]"
                          >
                            <HabitIcon name={habit.icon} color={habit.color} size={14} />
                            <span className="truncate max-w-[10rem]">{habit.name}</span>
                            <button
                              type="button"
                              onClick={() => link && actions.unlinkGoal(link.id)}
                              aria-label={`Unlink ${habit.name}`}
                              className="size-6 rounded-full grid place-items-center text-ink-3 hover:text-danger"
                            >
                              <X aria-hidden className="size-3" />
                            </button>
                          </span>
                        );
                      })}
                      {linkedTasks.map((task) => {
                        const link = links.find((l) => l.task_id === task.id);
                        return (
                          <span
                            key={task.id}
                            className={cn(
                              'inline-flex items-center gap-1.5 h-8 pl-2.5 pr-1 rounded-full bg-surface-2 text-[13px]',
                              task.completed_at && 'text-ink-3 line-through',
                            )}
                          >
                            <span className="truncate max-w-[10rem]">{task.title}</span>
                            <button
                              type="button"
                              onClick={() => link && actions.unlinkGoal(link.id)}
                              aria-label={`Unlink ${task.title}`}
                              className="size-6 rounded-full grid place-items-center text-ink-3 hover:text-danger"
                            >
                              <X aria-hidden className="size-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p className="text-[13px] text-ink-3 mt-3">
                    Nothing linked yet — progress appears once you connect a habit or task.
                  </p>
                )}

                <div className="flex items-center gap-2 mt-4 pt-3 border-t border-line">
                  <Button variant="ghost" size="sm" onClick={() => setLinking(goal)}>
                    <Plus aria-hidden className="size-4" />
                    Link habits & tasks
                  </Button>
                  <div className="grow" />
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(goal)}
                    aria-label={`Delete ${goal.name}`}
                    className="size-9 rounded-full grid place-items-center text-ink-3 hover:text-danger press"
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Button
        variant="secondary"
        size="lg"
        block
        className="mt-4 sm:hidden"
        onClick={() => {
          setEditing(null);
          setEditorOpen(true);
        }}
      >
        <Plus aria-hidden className="size-4" strokeWidth={2.4} />
        New goal
      </Button>

      <div className="h-8" />

      <GoalEditor open={editorOpen} onClose={() => setEditorOpen(false)} goal={editing} />

      {linking ? <LinkSheet goal={linking} onClose={() => setLinking(null)} /> : null}

      {confirmDelete ? (
        <ConfirmSheet
          open
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => {
            actions.deleteGoal(confirmDelete.id);
            setConfirmDelete(null);
          }}
          title={`Delete ${confirmDelete.name}?`}
          message="The habits and tasks linked to it are not affected — only the goal itself is removed."
        />
      ) : null}
    </div>
  );
}

function GoalEditor({ open, onClose, goal }: { open: boolean; onClose: () => void; goal: Goal | null }) {
  const actions = useActions();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(goal?.name ?? '');
    setDescription(goal?.description ?? '');
    setDeadline(goal?.deadline ?? '');
    setError(null);
  }, [goal, open]);

  function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Give the goal a name.');
      return;
    }
    const payload = {
      name: trimmed,
      description: description.trim() || null,
      deadline: deadline || null,
    };
    if (goal) actions.updateGoal(goal, payload);
    else actions.createGoal(payload);
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={goal ? 'Edit goal' : 'New goal'}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" size="md" block onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="md" block onClick={save}>
            {goal ? 'Save' : 'Create'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Goal" error={error}>
          {({ id }) => (
            <Input
              id={id}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Build my body"
              autoFocus={!goal}
              maxLength={120}
            />
          )}
        </Field>
        <Field label="Why it matters" hint="Optional">
          {({ id }) => (
            <Textarea
              id={id}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="A sentence you will want to read in three months."
            />
          )}
        </Field>
        <Field label="Deadline" hint="Optional">
          {({ id }) => (
            <Input id={id} type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="tnum" />
          )}
        </Field>
      </div>
    </Sheet>
  );
}

function LinkSheet({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const { data } = useStore();
  const actions = useActions();
  const today = useToday();

  const links = data.goalLinks.filter((l) => l.goal_id === goal.id);
  const linkedHabitIds = new Set(links.map((l) => l.habit_id));
  const linkedTaskIds = new Set(links.map((l) => l.task_id));

  const habits = activeHabits(data.habits);
  const tasks = data.tasks
    .filter((t) => t.parent_id === null && t.completed_at === null)
    .slice()
    .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
    .slice(0, 30);

  return (
    <Sheet open onClose={onClose} title={`Link to ${goal.name}`} size="lg">
      <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3 mb-2">Habits</p>
      <div className="border border-line rounded-ctl overflow-hidden mb-5">
        {habits.length === 0 ? (
          <p className="px-4 py-6 text-center text-[14px] text-ink-2">No habits yet.</p>
        ) : (
          habits.map((habit) => {
            const linked = linkedHabitIds.has(habit.id);
            const link = links.find((l) => l.habit_id === habit.id);
            return (
              <button
                key={habit.id}
                type="button"
                onClick={() =>
                  linked && link ? actions.unlinkGoal(link.id) : actions.linkGoal(goal.id, { habitId: habit.id })
                }
                aria-pressed={linked}
                className="w-full flex items-center gap-3 px-3.5 py-3 border-b border-line last:border-b-0 text-left hover:bg-surface-2"
              >
                <HabitIcon name={habit.icon} color={habit.color} size={17} />
                <span className="grow min-w-0 text-[15px] truncate">{habit.name}</span>
                <span
                  className={cn(
                    'size-[22px] rounded-[7px] border-2 grid place-items-center shrink-0',
                    linked ? 'bg-accent border-accent text-accent-fg' : 'border-line-strong text-transparent',
                  )}
                >
                  <Check aria-hidden className="size-3" strokeWidth={3.4} />
                </span>
              </button>
            );
          })
        )}
      </div>

      <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3 mb-2">Open tasks</p>
      <div className="border border-line rounded-ctl overflow-hidden">
        {tasks.length === 0 ? (
          <p className="px-4 py-6 text-center text-[14px] text-ink-2">No open tasks.</p>
        ) : (
          tasks.map((task) => {
            const linked = linkedTaskIds.has(task.id);
            const link = links.find((l) => l.task_id === task.id);
            return (
              <button
                key={task.id}
                type="button"
                onClick={() =>
                  linked && link ? actions.unlinkGoal(link.id) : actions.linkGoal(goal.id, { taskId: task.id })
                }
                aria-pressed={linked}
                className="w-full flex items-center gap-3 px-3.5 py-3 border-b border-line last:border-b-0 text-left hover:bg-surface-2"
              >
                <span className="grow min-w-0">
                  <span className="block text-[15px] truncate">{task.title}</span>
                  {task.due_date ? (
                    <span className="block text-[12px] text-ink-3 tnum">
                      {formatShortDate(task.due_date)}
                      {task.due_date < today ? ' · overdue' : ''}
                    </span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    'size-[22px] rounded-[7px] border-2 grid place-items-center shrink-0',
                    linked ? 'bg-accent border-accent text-accent-fg' : 'border-line-strong text-transparent',
                  )}
                >
                  <Check aria-hidden className="size-3" strokeWidth={3.4} />
                </span>
              </button>
            );
          })
        )}
      </div>
    </Sheet>
  );
}
