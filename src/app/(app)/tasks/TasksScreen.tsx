'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronDown, ListTodo, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState, Segmented } from '@/components/ui/Bits';
import { Input } from '@/components/ui/Field';
import { TaskRow } from '@/components/tasks/TaskRow';
import { TaskEditor } from '@/components/tasks/TaskEditor';
import { cn } from '@/lib/cn';
import { useStore } from '@/lib/store/DataProvider';
import { useActions } from '@/lib/store/actions';
import { useToday } from '@/lib/store/hooks';
import { groupTasks, rootTasks } from '@/lib/domain/tasks';
import { subtasksOf } from '@/lib/domain/derive';
import type { Task } from '@/lib/types';

type View = 'today' | 'upcoming' | 'all';

/**
 * The task list.
 *
 * Three views rather than a filter panel: what needs doing now, what is coming,
 * and everything. Categories group *within* a view instead of being a fourth
 * view, because a category is a property of a task, not a place tasks live.
 */
export function TasksScreen() {
  const { data } = useStore();
  const actions = useActions();
  const today = useToday();
  const params = useSearchParams();

  const [view, setView] = useState<View>('today');
  const [showCompleted, setShowCompleted] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [quick, setQuick] = useState('');

  // Quick-add deep link (?new=1).
  //
  // Keyed on the serialised query string, not on the params object.
  // useSearchParams() hands back a fresh object on every render, so depending on
  // it directly would re-run this effect continuously and pop the editor open
  // again every time the user closed it.
  const search = params.toString();
  useEffect(() => {
    if (new URLSearchParams(search).get('new') === '1') {
      setEditing(null);
      setEditorOpen(true);
    }
  }, [search]);

  const visible = useMemo(() => {
    const roots = rootTasks(data.tasks);
    if (view === 'today') {
      return roots.filter(
        (t) => t.completed_at === null && t.due_date !== null && t.due_date <= today,
      );
    }
    if (view === 'upcoming') {
      return roots.filter((t) => t.completed_at === null && t.due_date !== null && t.due_date > today);
    }
    return roots;
  }, [data.tasks, today, view]);

  const groups = useMemo(
    () => groupTasks(visible, today, { includeCompleted: showCompleted && view === 'all' }),
    [visible, today, showCompleted, view],
  );

  const openCount = rootTasks(data.tasks).filter((t) => t.completed_at === null).length;
  const overdueCount = rootTasks(data.tasks).filter(
    (t) => t.completed_at === null && t.due_date !== null && t.due_date < today,
  ).length;

  function openEdit(task: Task) {
    setEditing(task);
    setEditorOpen(true);
  }

  function addQuick(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = quick.trim();
    if (!trimmed) return;
    actions.createTask({
      title: trimmed,
      // A task typed into the Today view is for today; typed elsewhere it lands
      // in the inbox with no date, which is what "Inbox" means.
      due_date: view === 'today' ? today : null,
    });
    setQuick('');
  }

  return (
    <div className="mx-auto w-full max-w-[860px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      <PageHeader
        title="Tasks"
        subtitle={
          openCount === 0
            ? 'Nothing open'
            : `${openCount} open${overdueCount > 0 ? ` · ${overdueCount} overdue` : ''}`
        }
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
            New task
          </Button>
        }
      />

      <Segmented
        label="View"
        value={view}
        onChange={setView}
        className="mb-4"
        options={[
          { value: 'today', label: 'Today' },
          { value: 'upcoming', label: 'Upcoming' },
          { value: 'all', label: 'All' },
        ]}
      />

      {/* Inline capture. One field, always in the same place. */}
      <form onSubmit={addQuick} className="flex gap-2 mb-4">
        <Input
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          placeholder={view === 'today' ? 'Add a task for today' : 'Add a task'}
          aria-label="Add a task"
          enterKeyHint="done"
        />
        <Button type="submit" variant="secondary" size="md" aria-label="Add task" disabled={!quick.trim()}>
          <Plus aria-hidden className="size-4" strokeWidth={2.4} />
        </Button>
      </form>

      {groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ListTodo aria-hidden className="size-5" />}
            title={
              view === 'today'
                ? 'Nothing due today'
                : view === 'upcoming'
                  ? 'Nothing scheduled ahead'
                  : 'No tasks yet'
            }
            message={
              view === 'today'
                ? 'A clear day. Anything you add above lands here.'
                : 'Add a task and give it a date to see it here.'
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`group-${group.key}`}>
              <h2
                id={`group-${group.key}`}
                className={cn(
                  'text-[13px] font-semibold uppercase tracking-[0.06em] mb-2 flex items-center gap-2',
                  group.key === 'overdue' ? 'text-danger' : 'text-ink-3',
                )}
              >
                {group.label}
                <span className="font-normal tnum text-ink-3">{group.tasks.length}</span>
              </h2>
              <Card className="overflow-hidden">
                {group.tasks.map((task) => (
                  <div key={task.id}>
                    <TaskRow task={task} today={today} onOpen={openEdit} showCategory />
                    {subtasksOf(data, task.id).map((sub) => (
                      <TaskRow key={sub.id} task={sub} today={today} nested />
                    ))}
                  </div>
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}

      {view === 'all' ? (
        <button
          type="button"
          onClick={() => setShowCompleted((v) => !v)}
          aria-expanded={showCompleted}
          className="mt-5 inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"
        >
          <ChevronDown
            aria-hidden
            className={cn('size-4 transition-transform duration-[160ms]', showCompleted && 'rotate-180')}
          />
          {showCompleted ? 'Hide completed' : 'Show completed'}
        </button>
      ) : null}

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
        New task
      </Button>

      <div className="h-8" />

      <TaskEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        task={editing}
        defaultDue={view === 'today' ? today : null}
      />
    </div>
  );
}
