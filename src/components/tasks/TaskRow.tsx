'use client';

import { useState } from 'react';
import { Check, ChevronRight, Repeat2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import { relativeDayLabel } from '@/lib/domain/dates';
import { subtaskProgress } from '@/lib/domain/tasks';
import type { ISODate, Task } from '@/lib/types';

const PRIORITY_DOT = ['', 'bg-ink-3', 'bg-streak', 'bg-danger'] as const;
const PRIORITY_NAME = ['', 'Low priority', 'Medium priority', 'High priority'] as const;

/**
 * A task line.
 *
 * The checkbox is a separate 44px target from the row body: tapping the box
 * completes, tapping the text opens the editor. Merging them would make it
 * impossible to open a task without first completing it, which is the single
 * most annoying bug in todo apps.
 */
export function TaskRow({
  task,
  today,
  onOpen,
  showCategory = false,
  nested = false,
}: {
  task: Task;
  today: ISODate;
  onOpen?: (task: Task) => void;
  showCategory?: boolean;
  nested?: boolean;
}) {
  const actions = useActions();
  const { data } = useStore();
  const [pop, setPop] = useState(false);

  const done = task.completed_at !== null;
  const overdue = !done && task.due_date !== null && task.due_date < today;
  const progress = subtaskProgress(task, data.tasks);
  const category = showCategory ? data.taskCategories.find((c) => c.id === task.category_id) : undefined;

  function toggle() {
    if (!done) {
      setPop(true);
      setTimeout(() => setPop(false), 320);
    }
    actions.toggleTask(task);
  }

  return (
    <div
      className={cn(
        'flex items-start gap-2.5 border-b border-line last:border-b-0',
        nested ? 'pl-9 pr-2 py-1.5 min-h-[44px]' : 'pl-3 pr-2 py-2 min-h-[52px]',
      )}
    >
      <button
        type="button"
        onClick={toggle}
        aria-pressed={done}
        aria-label={done ? `Mark ${task.title} as not done` : `Complete ${task.title}`}
        className={cn('size-11 -ml-1 shrink-0 grid place-items-center press', pop && 'animate-pop')}
      >
        <span
          className={cn(
            'size-[22px] rounded-[7px] border-2 grid place-items-center transition-colors duration-[160ms]',
            done ? 'bg-accent border-accent text-accent-fg' : 'border-line-strong text-transparent',
          )}
        >
          <Check
            aria-hidden
            className={cn('size-3 transition-opacity', done ? 'opacity-100' : 'opacity-0')}
            strokeWidth={3.4}
          />
        </span>
      </button>

      <button
        type="button"
        onClick={() => onOpen?.(task)}
        disabled={!onOpen}
        className="grow min-w-0 text-left py-1.5 disabled:cursor-default"
      >
        <span className="flex items-center gap-1.5">
          {task.priority > 0 && !done ? (
            <span
              aria-label={PRIORITY_NAME[task.priority]}
              title={PRIORITY_NAME[task.priority]}
              className={cn('size-1.5 rounded-full shrink-0', PRIORITY_DOT[task.priority])}
            />
          ) : null}
          <span
            className={cn(
              'text-[15px] leading-snug break-words',
              done && 'text-ink-3 line-through decoration-ink-3/50',
            )}
          >
            {task.title}
          </span>
        </span>

        <span className="flex items-center gap-2 mt-0.5 text-[12px] text-ink-3">
          {task.due_date && !done ? (
            <span className={cn('tnum', overdue && 'text-danger font-medium')}>
              {relativeDayLabel(task.due_date, today)}
            </span>
          ) : null}
          {task.recur_kind !== 'none' ? <Repeat2 aria-hidden className="size-3" /> : null}
          {progress ? (
            <span className="tnum">
              {progress.done}/{progress.total}
            </span>
          ) : null}
          {category ? <span className="truncate">{category.name}</span> : null}
          {task.notes?.trim() ? <span className="truncate">· {task.notes.trim().slice(0, 40)}</span> : null}
        </span>
      </button>

      {onOpen ? (
        <ChevronRight aria-hidden className="size-4 text-ink-3 shrink-0 mt-3.5 mr-1" />
      ) : null}
    </div>
  );
}
