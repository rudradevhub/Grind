'use client';

import { useCallback, useMemo } from 'react';
import { useStore } from './DataProvider';
import { newId, type Row } from './schema';
import { todayISO } from '@/lib/domain/dates';
import { completionValue, entryKey } from '@/lib/domain/habits';
import { nextDueDate, sortOrderForBottom, sortOrderForTop } from '@/lib/domain/tasks';
import type {
  Book,
  BookStatus,
  FocusCategory,
  Goal,
  Habit,
  HabitEntry,
  ISODate,
  Task,
} from '@/lib/types';

/**
 * The write API for the whole app.
 *
 * Every screen goes through these functions rather than touching `upsert`
 * directly, so the rules that keep rows consistent — a habit entry always
 * carries its habit id and date, completing a recurring task always spawns the
 * next one, finishing a book always stamps a date — live in one place instead of
 * being re-implemented per screen.
 *
 * All of them are synchronous and optimistic. The store owns queueing, retry and
 * reconciliation, so callers never await a network round trip to update the UI.
 */
export function useActions() {
  const { data, upsert, remove, updateProfile, userId } = useStore();

  const uid = userId ?? '';
  const today = todayISO();

  // ---------------------------------------------------------------------------
  // Habits
  // ---------------------------------------------------------------------------

  /** The existing entry for a habit on a date, if any. */
  const findEntry = useCallback(
    (habitId: string, date: ISODate): HabitEntry | undefined =>
      data.habitEntries.find((e) => e.habit_id === habitId && e.date === date),
    [data.habitEntries],
  );

  const writeEntry = useCallback(
    (habitId: string, date: ISODate, patch: { value?: number | null; skipped?: boolean; note?: string | null }) => {
      const existing = findEntry(habitId, date);
      upsert('habit_entries', {
        id: existing?.id ?? newId(),
        user_id: uid,
        habit_id: habitId,
        date,
        value: patch.value !== undefined ? patch.value : (existing?.value ?? null),
        skipped: patch.skipped !== undefined ? patch.skipped : (existing?.skipped ?? false),
        note: patch.note !== undefined ? patch.note : (existing?.note ?? null),
      } as Row);
    },
    [findEntry, uid, upsert],
  );

  const setHabitValue = useCallback(
    (habit: Habit, date: ISODate, value: number | null) => {
      // Clearing a value also clears any skip, so one tap always returns the row
      // to a clean "nothing logged" state.
      writeEntry(habit.id, date, value === null ? { value: null, skipped: false } : { value, skipped: false });
    },
    [writeEntry],
  );

  /** One-tap complete / un-complete for the dashboard. */
  const toggleHabit = useCallback(
    (habit: Habit, date: ISODate, currentlyDone: boolean) => {
      if (currentlyDone) {
        setHabitValue(habit, date, null);
        return;
      }
      setHabitValue(habit, date, completionValue(habit));
    },
    [setHabitValue],
  );

  /** Mark an avoid habit as broken rather than merely untouched. */
  const breakHabit = useCallback(
    (habit: Habit, date: ISODate) => setHabitValue(habit, date, 0),
    [setHabitValue],
  );

  const setSkipped = useCallback(
    (habit: Habit, date: ISODate, skipped: boolean) => {
      writeEntry(habit.id, date, skipped ? { skipped: true, value: null } : { skipped: false });
    },
    [writeEntry],
  );

  const createHabit = useCallback(
    (habit: Partial<Habit> & Pick<Habit, 'name'>) => {
      const id = habit.id ?? newId();
      upsert('habits', {
        id,
        user_id: uid,
        name: habit.name,
        icon: habit.icon ?? 'circle',
        color: habit.color ?? 'neutral',
        kind: habit.kind ?? 'binary',
        direction: habit.direction ?? 'at_least',
        target_value: habit.target_value ?? null,
        unit: habit.unit ?? null,
        step: habit.step ?? null,
        schedule: habit.schedule ?? 'daily',
        days_of_week: habit.days_of_week ?? [],
        weekly_target: habit.weekly_target ?? null,
        special_kind: habit.special_kind ?? null,
        reminder_time: habit.reminder_time ?? null,
        reminder_on: habit.reminder_on ?? false,
        sort_order: habit.sort_order ?? sortOrderForBottom(data.habits),
        is_paused: habit.is_paused ?? false,
        is_archived: habit.is_archived ?? false,
      } as Row);
      return id;
    },
    [data.habits, uid, upsert],
  );

  const updateHabit = useCallback(
    (habit: Habit, patch: Partial<Habit>) => {
      upsert('habits', { ...habit, ...patch } as unknown as Row);
    },
    [upsert],
  );

  /**
   * Archiving is the default; it keeps the history that streaks and analytics
   * are built from. Deleting is offered separately and is genuinely destructive.
   */
  const archiveHabit = useCallback(
    (habit: Habit, archived = true) => updateHabit(habit, { is_archived: archived }),
    [updateHabit],
  );

  const deleteHabit = useCallback((habit: Habit) => remove('habits', habit.id), [remove]);

  const reorderHabits = useCallback(
    (changes: { id: string; sort_order: number }[]) => {
      for (const change of changes) {
        const habit = data.habits.find((h) => h.id === change.id);
        if (habit) upsert('habits', { ...habit, sort_order: change.sort_order } as unknown as Row);
      }
    },
    [data.habits, upsert],
  );

  // ---------------------------------------------------------------------------
  // Water
  // ---------------------------------------------------------------------------

  const addWater = useCallback(
    (amountMl: number, date: ISODate = today) => {
      if (amountMl === 0) return null;
      const id = newId();
      upsert('water_entries', {
        id,
        user_id: uid,
        date,
        amount_ml: Math.round(amountMl),
        logged_at: new Date().toISOString(),
      } as Row);
      return id;
    },
    [today, uid, upsert],
  );

  const removeWater = useCallback((id: string) => remove('water_entries', id), [remove]);

  // ---------------------------------------------------------------------------
  // Tasks
  // ---------------------------------------------------------------------------

  const createTask = useCallback(
    (task: Partial<Task> & Pick<Task, 'title'>) => {
      const id = task.id ?? newId();
      const siblings = data.tasks.filter((t) => t.parent_id === (task.parent_id ?? null));
      upsert('tasks', {
        id,
        user_id: uid,
        parent_id: task.parent_id ?? null,
        category_id: task.category_id ?? null,
        title: task.title.trim(),
        notes: task.notes ?? null,
        priority: task.priority ?? 0,
        due_date: task.due_date ?? null,
        completed_at: task.completed_at ?? null,
        sort_order: task.sort_order ?? sortOrderForTop(siblings),
        recur_kind: task.recur_kind ?? 'none',
        recur_interval: task.recur_interval ?? 1,
        recur_days: task.recur_days ?? [],
      } as Row);
      return id;
    },
    [data.tasks, uid, upsert],
  );

  const updateTask = useCallback(
    (task: Task, patch: Partial<Task>) => upsert('tasks', { ...task, ...patch } as unknown as Row),
    [upsert],
  );

  /**
   * Completing a recurring task closes this occurrence and opens the next one,
   * so the series keeps its history instead of a single row silently jumping
   * forward in time.
   */
  const toggleTask = useCallback(
    (task: Task) => {
      if (task.completed_at) {
        updateTask(task, { completed_at: null });
        return;
      }
      updateTask(task, { completed_at: new Date().toISOString() });

      if (task.recur_kind !== 'none' && task.parent_id === null) {
        const due = nextDueDate(task, today);
        if (due) {
          createTask({
            title: task.title,
            notes: task.notes,
            priority: task.priority,
            category_id: task.category_id,
            due_date: due,
            sort_order: task.sort_order,
            recur_kind: task.recur_kind,
            recur_interval: task.recur_interval,
            recur_days: task.recur_days,
          });
        }
      }
    },
    [createTask, today, updateTask],
  );

  const deleteTask = useCallback((task: Task) => remove('tasks', task.id), [remove]);

  const reorderTasks = useCallback(
    (changes: { id: string; sort_order: number }[]) => {
      for (const change of changes) {
        const task = data.tasks.find((t) => t.id === change.id);
        if (task) upsert('tasks', { ...task, sort_order: change.sort_order } as unknown as Row);
      }
    },
    [data.tasks, upsert],
  );

  const createCategory = useCallback(
    (name: string, color = 'neutral') => {
      const id = newId();
      upsert('task_categories', {
        id,
        user_id: uid,
        name: name.trim(),
        color,
        sort_order: sortOrderForBottom(data.taskCategories),
      } as Row);
      return id;
    },
    [data.taskCategories, uid, upsert],
  );

  const deleteCategory = useCallback((id: string) => remove('task_categories', id), [remove]);

  // ---------------------------------------------------------------------------
  // Journal + gratitude
  // ---------------------------------------------------------------------------

  const saveJournal = useCallback(
    (
      date: ISODate,
      patch: Partial<Pick<import('@/lib/types').JournalEntry, 'went_well' | 'improve' | 'feeling' | 'mood' | 'energy'>>,
    ) => {
      const existing = data.journalEntries.find((j) => j.date === date);
      upsert('journal_entries', {
        id: existing?.id ?? newId(),
        user_id: uid,
        date,
        went_well: patch.went_well !== undefined ? patch.went_well : (existing?.went_well ?? null),
        improve: patch.improve !== undefined ? patch.improve : (existing?.improve ?? null),
        feeling: patch.feeling !== undefined ? patch.feeling : (existing?.feeling ?? null),
        mood: patch.mood !== undefined ? patch.mood : (existing?.mood ?? null),
        energy: patch.energy !== undefined ? patch.energy : (existing?.energy ?? null),
      } as Row);
    },
    [data.journalEntries, uid, upsert],
  );

  const setGratitude = useCallback(
    (date: ISODate, position: number, text: string) => {
      const existing = data.gratitudeEntries.find((g) => g.date === date && g.position === position);
      upsert('gratitude_entries', {
        id: existing?.id ?? newId(),
        user_id: uid,
        date,
        position,
        text,
      } as Row);
    },
    [data.gratitudeEntries, uid, upsert],
  );

  // ---------------------------------------------------------------------------
  // Focus
  // ---------------------------------------------------------------------------

  const saveFocusSession = useCallback(
    (session: {
      id?: string;
      startedAt: Date;
      endedAt: Date;
      seconds: number;
      category: FocusCategory;
      note?: string | null;
      completed: boolean;
      date?: ISODate;
    }) => {
      const id = session.id ?? newId();
      upsert('focus_sessions', {
        id,
        user_id: uid,
        // Dated by when the session STARTED, so a session running past midnight
        // counts toward the day the work was actually begun.
        date: session.date ?? todayISO(session.startedAt),
        started_at: session.startedAt.toISOString(),
        ended_at: session.endedAt.toISOString(),
        duration_seconds: Math.max(0, Math.round(session.seconds)),
        category: session.category,
        note: session.note ?? null,
        completed: session.completed,
      } as Row);
      return id;
    },
    [uid, upsert],
  );

  const deleteFocusSession = useCallback((id: string) => remove('focus_sessions', id), [remove]);

  // ---------------------------------------------------------------------------
  // Reading
  // ---------------------------------------------------------------------------

  const createBook = useCallback(
    (book: Partial<Book> & Pick<Book, 'title'>) => {
      const id = book.id ?? newId();
      upsert('books', {
        id,
        user_id: uid,
        title: book.title.trim(),
        author: book.author ?? null,
        total_pages: book.total_pages ?? null,
        current_page: book.current_page ?? 0,
        status: book.status ?? 'reading',
        started_at: book.started_at ?? (book.status === 'want' ? null : today),
        finished_at: book.finished_at ?? null,
        sort_order: book.sort_order ?? sortOrderForTop(data.books),
      } as Row);
      return id;
    },
    [data.books, today, uid, upsert],
  );

  const updateBook = useCallback(
    (book: Book, patch: Partial<Book>) => {
      const next = { ...book, ...patch };
      // Keep the derived fields honest without making the caller remember them.
      if (patch.status === 'completed' && !next.finished_at) next.finished_at = today;
      if (patch.status && patch.status !== 'completed') next.finished_at = null;
      if (patch.status === 'reading' && !next.started_at) next.started_at = today;
      if (next.total_pages && next.current_page > next.total_pages) {
        next.current_page = next.total_pages;
      }
      upsert('books', next as unknown as Row);
    },
    [today, upsert],
  );

  const deleteBook = useCallback((id: string) => remove('books', id), [remove]);

  /**
   * Logs pages read and advances the book in one step, because "I read 20 pages"
   * and "I am now on page 152" are the same event to the user.
   */
  const logReading = useCallback(
    (input: { bookId: string | null; pages: number; minutes?: number; date?: ISODate }) => {
      const date = input.date ?? today;
      const id = newId();
      upsert('reading_sessions', {
        id,
        user_id: uid,
        book_id: input.bookId,
        date,
        pages: Math.max(0, Math.round(input.pages)),
        minutes: Math.max(0, Math.round(input.minutes ?? 0)),
      } as Row);

      if (input.bookId) {
        const book = data.books.find((b) => b.id === input.bookId);
        if (book) {
          const nextPage = book.total_pages
            ? Math.min(book.total_pages, book.current_page + input.pages)
            : book.current_page + input.pages;
          const finished = Boolean(book.total_pages && nextPage >= book.total_pages);
          updateBook(book, {
            current_page: Math.round(nextPage),
            ...(finished ? { status: 'completed' as BookStatus, finished_at: date } : {}),
          });
        }
      }
      return id;
    },
    [data.books, today, uid, updateBook, upsert],
  );

  // ---------------------------------------------------------------------------
  // Goals
  // ---------------------------------------------------------------------------

  const createGoal = useCallback(
    (goal: Partial<Goal> & Pick<Goal, 'name'>) => {
      const id = goal.id ?? newId();
      upsert('goals', {
        id,
        user_id: uid,
        name: goal.name.trim(),
        description: goal.description ?? null,
        deadline: goal.deadline ?? null,
        status: goal.status ?? 'active',
        sort_order: goal.sort_order ?? sortOrderForBottom(data.goals),
      } as Row);
      return id;
    },
    [data.goals, uid, upsert],
  );

  const updateGoal = useCallback(
    (goal: Goal, patch: Partial<Goal>) => upsert('goals', { ...goal, ...patch } as unknown as Row),
    [upsert],
  );

  const deleteGoal = useCallback((id: string) => remove('goals', id), [remove]);

  const linkGoal = useCallback(
    (goalId: string, link: { habitId?: string; taskId?: string }) => {
      const already = data.goalLinks.some(
        (l) =>
          l.goal_id === goalId &&
          ((link.habitId && l.habit_id === link.habitId) || (link.taskId && l.task_id === link.taskId)),
      );
      if (already) return;
      upsert('goal_links', {
        id: newId(),
        user_id: uid,
        goal_id: goalId,
        habit_id: link.habitId ?? null,
        task_id: link.taskId ?? null,
      } as Row);
    },
    [data.goalLinks, uid, upsert],
  );

  const unlinkGoal = useCallback((linkId: string) => remove('goal_links', linkId), [remove]);

  // ---------------------------------------------------------------------------
  // Reminders
  // ---------------------------------------------------------------------------

  const saveReminder = useCallback(
    (reminder: Partial<import('@/lib/types').Reminder> & { kind: import('@/lib/types').ReminderKind; time: string }) => {
      const id = reminder.id ?? newId();
      upsert('reminders', {
        id,
        user_id: uid,
        kind: reminder.kind,
        habit_id: reminder.habit_id ?? null,
        label: reminder.label ?? '',
        time: reminder.time,
        days: reminder.days ?? [0, 1, 2, 3, 4, 5, 6],
        enabled: reminder.enabled ?? true,
      } as Row);
      return id;
    },
    [uid, upsert],
  );

  const deleteReminder = useCallback((id: string) => remove('reminders', id), [remove]);

  return useMemo(
    () => ({
      today,
      entryKeyOf: entryKey,
      findEntry,
      setHabitValue,
      toggleHabit,
      breakHabit,
      setSkipped,
      createHabit,
      updateHabit,
      archiveHabit,
      deleteHabit,
      reorderHabits,
      addWater,
      removeWater,
      createTask,
      updateTask,
      toggleTask,
      deleteTask,
      reorderTasks,
      createCategory,
      deleteCategory,
      saveJournal,
      setGratitude,
      saveFocusSession,
      deleteFocusSession,
      createBook,
      updateBook,
      deleteBook,
      logReading,
      createGoal,
      updateGoal,
      deleteGoal,
      linkGoal,
      unlinkGoal,
      saveReminder,
      deleteReminder,
      updateProfile,
    }),
    [
      today, findEntry, setHabitValue, toggleHabit, breakHabit, setSkipped,
      createHabit, updateHabit, archiveHabit, deleteHabit, reorderHabits,
      addWater, removeWater, createTask, updateTask, toggleTask, deleteTask,
      reorderTasks, createCategory, deleteCategory, saveJournal, setGratitude,
      saveFocusSession, deleteFocusSession, createBook, updateBook, deleteBook,
      logReading, createGoal, updateGoal, deleteGoal, linkGoal, unlinkGoal,
      saveReminder, deleteReminder, updateProfile,
    ],
  );
}

export type Actions = ReturnType<typeof useActions>;
