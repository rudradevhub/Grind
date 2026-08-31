/**
 * Task grouping and recurrence.
 *
 * Tasks are deliberately a different concept from habits: a habit is something
 * you repeat forever and measure consistency on, a task is something you finish
 * once and it goes away. Mixing them is what makes most productivity apps feel
 * heavy, so nothing here reaches into the habit model.
 */

import type { ISODate, Task, TaskRecurKind } from '@/lib/types';
import { addDays, addMonths, dayOfWeek, startOfWeek } from './dates';

export const PRIORITY_LABEL = ['None', 'Low', 'Medium', 'High'] as const;

export type TaskBucket = 'overdue' | 'today' | 'tomorrow' | 'upcoming' | 'someday' | 'completed';

export interface TaskGroup {
  key: TaskBucket;
  label: string;
  tasks: Task[];
}

/** Root tasks only — subtasks are rendered nested under their parent. */
export function rootTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter((t) => t.parent_id === null);
}

export function isComplete(task: Task): boolean {
  return task.completed_at !== null;
}

export function bucketFor(task: Task, today: ISODate): TaskBucket {
  if (isComplete(task)) return 'completed';
  if (!task.due_date) return 'someday';
  if (task.due_date < today) return 'overdue';
  if (task.due_date === today) return 'today';
  if (task.due_date === addDays(today, 1)) return 'tomorrow';
  return 'upcoming';
}

/**
 * Sort order within a list: manual position first, then priority, then due date.
 * Manual order wins so a drag always sticks, which is the whole point of drag.
 */
export function compareTasks(a: Task, b: Task): number {
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  if (a.priority !== b.priority) return b.priority - a.priority;
  const ad = a.due_date ?? '9999-12-31';
  const bd = b.due_date ?? '9999-12-31';
  if (ad !== bd) return ad.localeCompare(bd);
  // A row created optimistically may not have a server timestamp yet.
  return (a.created_at ?? '').localeCompare(b.created_at ?? '');
}

const BUCKET_LABEL: Record<TaskBucket, string> = {
  overdue: 'Overdue',
  today: 'Today',
  tomorrow: 'Tomorrow',
  upcoming: 'Upcoming',
  someday: 'Inbox',
  completed: 'Completed',
};

const BUCKET_ORDER: TaskBucket[] = ['overdue', 'today', 'tomorrow', 'upcoming', 'someday', 'completed'];

export function groupTasks(
  tasks: readonly Task[],
  today: ISODate,
  options: { includeCompleted?: boolean } = {},
): TaskGroup[] {
  const groups = new Map<TaskBucket, Task[]>();
  for (const task of rootTasks(tasks)) {
    const bucket = bucketFor(task, today);
    if (bucket === 'completed' && !options.includeCompleted) continue;
    const list = groups.get(bucket);
    if (list) list.push(task);
    else groups.set(bucket, [task]);
  }
  return BUCKET_ORDER.filter((b) => groups.has(b)).map((key) => ({
    key,
    label: BUCKET_LABEL[key],
    tasks: (groups.get(key) ?? []).sort(compareTasks),
  }));
}

/** Open root tasks due today or earlier — what the dashboard shows. */
export function todayTasks(tasks: readonly Task[], today: ISODate): Task[] {
  return rootTasks(tasks)
    .filter((t) => !isComplete(t) && t.due_date !== null && t.due_date <= today)
    .sort(compareTasks);
}

// -----------------------------------------------------------------------------
// Recurrence
// -----------------------------------------------------------------------------

/**
 * The next due date after completing a recurring task.
 *
 * Recurrence is computed from the *due date*, not from the completion date, so
 * finishing Monday's task on Wednesday still schedules the next one for Monday
 * rather than quietly drifting the whole series later every time you are late.
 * The result is then pushed forward until it is in the future, so a task
 * neglected for three weeks reappears once, not twenty-one times.
 */
export function nextDueDate(task: Task, today: ISODate): ISODate | null {
  if (task.recur_kind === 'none') return null;
  const from = task.due_date ?? today;
  let next = advance(from, task.recur_kind, task.recur_interval, task.recur_days);
  let guard = 0;
  while (next <= today && guard < 400) {
    next = advance(next, task.recur_kind, task.recur_interval, task.recur_days);
    guard += 1;
  }
  return next;
}

function advance(from: ISODate, kind: TaskRecurKind, interval: number, days: number[]): ISODate {
  const step = Math.max(1, interval);
  switch (kind) {
    case 'daily':
      return addDays(from, step);
    case 'weekly': {
      if (days.length === 0) return addDays(from, 7 * step);
      // Walk forward to the next selected weekday within the same cycle; if the
      // week is exhausted, jump to the first selected day of the next cycle.
      const sorted = [...new Set(days)].sort((a, b) => a - b);
      const current = dayOfWeek(from);
      const later = sorted.find((d) => d > current);
      if (later !== undefined) return addDays(from, later - current);
      const first = sorted[0] as number;
      const weekStart = startOfWeek(from, 0);
      return addDays(weekStart, 7 * step + first);
    }
    case 'monthly':
      return addMonths(from, step);
    default:
      return addDays(from, 1);
  }
}

export function describeRecurrence(task: Task): string {
  if (task.recur_kind === 'none') return '';
  const n = task.recur_interval;
  const every = n === 1 ? 'Every' : `Every ${n}`;
  switch (task.recur_kind) {
    case 'daily':
      return n === 1 ? 'Every day' : `${every} days`;
    case 'weekly':
      return n === 1 ? 'Every week' : `${every} weeks`;
    case 'monthly':
      return n === 1 ? 'Every month' : `${every} months`;
    default:
      return '';
  }
}

/** Progress of a parent task, derived from its subtasks. Null when it has none. */
export function subtaskProgress(
  task: Task,
  all: readonly Task[],
): { done: number; total: number } | null {
  const children = all.filter((t) => t.parent_id === task.id);
  if (children.length === 0) return null;
  return { done: children.filter(isComplete).length, total: children.length };
}

/**
 * A sort_order that places a new item at the top of its list without having to
 * renumber every sibling. Sparse integers leave room for later insertions.
 */
export function sortOrderForTop(siblings: readonly { sort_order: number }[]): number {
  if (siblings.length === 0) return 0;
  return Math.min(...siblings.map((s) => s.sort_order)) - 1000;
}

export function sortOrderForBottom(siblings: readonly { sort_order: number }[]): number {
  if (siblings.length === 0) return 0;
  return Math.max(...siblings.map((s) => s.sort_order)) + 1000;
}

/**
 * Reorders `ids` so that the item at `from` sits at `to`, and returns the new
 * sort_order for every item that moved. Renumbering the whole list keeps the
 * result stable and avoids the fractional-index drift that eventually collides.
 */
export function reorder<T extends { id: string; sort_order: number }>(
  items: readonly T[],
  from: number,
  to: number,
): { id: string; sort_order: number }[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return [];
  const next = items.slice();
  const [moved] = next.splice(from, 1);
  if (!moved) return [];
  next.splice(to, 0, moved);
  const changes: { id: string; sort_order: number }[] = [];
  next.forEach((item, i) => {
    const order = i * 1000;
    if (item.sort_order !== order) changes.push({ id: item.id, sort_order: order });
  });
  return changes;
}
