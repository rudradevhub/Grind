'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Sheet, ConfirmSheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Bits';
import { TaskRow } from './TaskRow';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import { addDays, todayISO, weekdayNarrow, weekdayOrder } from '@/lib/domain/dates';
import { subtasksOf } from '@/lib/domain/derive';
import type { ISODate, Task, TaskRecurKind } from '@/lib/types';

const NEW_CATEGORY = '__new__';

const PRIORITIES = [
  { value: '0', label: 'None' },
  { value: '1', label: 'Low' },
  { value: '2', label: 'Med' },
  { value: '3', label: 'High' },
];

export function TaskEditor({
  open,
  onClose,
  task,
  defaultDue,
}: {
  open: boolean;
  onClose: () => void;
  task?: Task | null;
  defaultDue?: ISODate | null;
}) {
  const actions = useActions();
  const { data } = useStore();
  const today = todayISO();

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [due, setDue] = useState<string>('');
  const [priority, setPriority] = useState(0);
  const [categoryId, setCategoryId] = useState<string>('');
  const [recur, setRecur] = useState<TaskRecurKind>('none');
  const [recurDays, setRecurDays] = useState<number[]>([]);
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const editing = Boolean(task);
  const [newCategory, setNewCategory] = useState<string | null>(null);

  function addCategory() {
    const trimmed = newCategory?.trim();
    if (!trimmed) return;
    const existing = data.taskCategories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
    setCategoryId(existing?.id ?? actions.createCategory(trimmed));
    setNewCategory(null);
  }
  const weekStartsOn = data.profile?.week_starts_on ?? 1;
  const subtasks = task ? subtasksOf(data, task.id) : [];

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? '');
    setNotes(task?.notes ?? '');
    setDue(task?.due_date ?? defaultDue ?? '');
    setPriority(task?.priority ?? 0);
    setCategoryId(task?.category_id ?? '');
    setRecur(task?.recur_kind ?? 'none');
    setRecurDays(task?.recur_days ?? []);
    setSubtaskDraft('');
    setNewCategory(null);
    setError(null);
  }, [open, task, defaultDue]);

  function save() {
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Give the task a title.');
      return;
    }
    const payload = {
      title: trimmed,
      notes: notes.trim() || null,
      due_date: due || null,
      priority,
      category_id: categoryId || null,
      recur_kind: recur,
      recur_days: recur === 'weekly' ? recurDays : [],
    };
    if (task) actions.updateTask(task, payload);
    else actions.createTask(payload);
    onClose();
  }

  function addSubtask() {
    const trimmed = subtaskDraft.trim();
    if (!trimmed || !task) return;
    actions.createTask({ title: trimmed, parent_id: task.id });
    setSubtaskDraft('');
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={editing ? 'Edit task' : 'New task'}
        size="lg"
        footer={
          <div className="flex gap-2">
            {editing ? (
              <Button variant="ghost" size="md" onClick={() => setConfirmDelete(true)} aria-label="Delete task" className="text-danger">
                <Trash2 aria-hidden className="size-4" />
              </Button>
            ) : null}
            <Button variant="secondary" size="md" onClick={onClose} className="grow">
              Cancel
            </Button>
            <Button variant="primary" size="md" onClick={save} className="grow">
              {editing ? 'Save' : 'Add task'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="Task" error={error}>
            {({ id }) => (
              <Input
                id={id}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What needs doing?"
                maxLength={300}
                autoFocus={!editing}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    save();
                  }
                }}
              />
            )}
          </Field>

          {/* Fast date choices before the date picker — most tasks are for today
              or tomorrow, and a native picker for that is three taps too many. */}
          <div>
            <p className="text-[13px] font-medium text-ink-2 mb-2">Due</p>
            <div className="flex flex-wrap gap-2 mb-2">
              {[
                { label: 'Today', value: today },
                { label: 'Tomorrow', value: addDays(today, 1) },
                { label: 'Next week', value: addDays(today, 7) },
                { label: 'No date', value: '' },
              ].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => setDue(option.value)}
                  className={cn(
                    'h-9 px-3 rounded-[10px] text-[13px] font-medium press',
                    due === option.value ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-ink-2',
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <Input
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              aria-label="Due date"
              className="tnum"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[13px] font-medium text-ink-2 mb-2">Priority</p>
              <Segmented
                label="Priority"
                size="sm"
                value={String(priority)}
                onChange={(v) => setPriority(Number(v))}
                options={PRIORITIES}
              />
            </div>
            <Field label="Category">
              {({ id }) => (
                <Select
                  id={id}
                  value={categoryId}
                  onChange={(e) => {
                    if (e.target.value === NEW_CATEGORY) setNewCategory('');
                    else setCategoryId(e.target.value);
                  }}
                >
                  <option value="">None</option>
                  {data.taskCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  <option value={NEW_CATEGORY}>+ New category…</option>
                </Select>
              )}
            </Field>
          </div>

          {newCategory !== null ? (
            <div className="flex gap-2">
              <Input
                autoFocus
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="e.g. College"
                aria-label="New category name"
                maxLength={60}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCategory();
                  }
                }}
              />
              <Button variant="secondary" onClick={addCategory} disabled={!newCategory.trim()}>
                Add
              </Button>
            </div>
          ) : null}

          <div>
            <p className="text-[13px] font-medium text-ink-2 mb-2">Repeat</p>
            <Segmented
              label="Repeat"
              size="sm"
              value={recur}
              onChange={setRecur}
              options={[
                { value: 'none', label: 'Never' },
                { value: 'daily', label: 'Daily' },
                { value: 'weekly', label: 'Weekly' },
                { value: 'monthly', label: 'Monthly' },
              ]}
            />
            {recur === 'weekly' ? (
              <div className="flex gap-1.5 mt-3">
                {weekdayOrder(weekStartsOn).map((dow) => {
                  const active = recurDays.includes(dow);
                  return (
                    <button
                      key={dow}
                      type="button"
                      aria-pressed={active}
                      aria-label={`Repeat on day ${dow}`}
                      onClick={() =>
                        setRecurDays((prev) =>
                          active ? prev.filter((d) => d !== dow) : [...prev, dow].sort((a, b) => a - b),
                        )
                      }
                      className={cn(
                        'flex-1 h-10 rounded-[10px] text-[13px] font-medium press',
                        active ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-ink-2',
                      )}
                    >
                      {weekdayNarrow(dow)}
                    </button>
                  );
                })}
              </div>
            ) : null}
            {recur !== 'none' ? (
              <p className="text-[12.5px] text-ink-3 mt-2">
                Completing this creates the next one automatically.
              </p>
            ) : null}
          </div>

          <Field label="Notes">
            {({ id }) => (
              <Textarea
                id={id}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="Anything worth remembering"
              />
            )}
          </Field>

          {/* Subtasks need a saved parent to hang from. */}
          {editing && task ? (
            <div className="pt-4 border-t border-line">
              <p className="text-[13px] font-medium text-ink-2 mb-2">
                Subtasks{subtasks.length > 0 ? ` (${subtasks.filter((s) => s.completed_at).length}/${subtasks.length})` : ''}
              </p>
              {subtasks.length > 0 ? (
                <div className="border border-line rounded-ctl overflow-hidden mb-2">
                  {subtasks.map((sub) => (
                    <TaskRow key={sub.id} task={sub} today={today} nested />
                  ))}
                </div>
              ) : null}
              <div className="flex gap-2">
                <Input
                  value={subtaskDraft}
                  onChange={(e) => setSubtaskDraft(e.target.value)}
                  placeholder="Add a step"
                  aria-label="New subtask"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSubtask();
                    }
                  }}
                />
                <Button variant="secondary" size="md" onClick={addSubtask} aria-label="Add subtask">
                  <Plus aria-hidden className="size-4" strokeWidth={2.4} />
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </Sheet>

      {task ? (
        <ConfirmSheet
          open={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => {
            actions.deleteTask(task);
            setConfirmDelete(false);
            onClose();
          }}
          title="Delete this task?"
          message={
            subtasks.length > 0
              ? `This also deletes its ${subtasks.length} subtask${subtasks.length === 1 ? '' : 's'}.`
              : 'This cannot be undone.'
          }
        />
      ) : null}
    </>
  );
}
