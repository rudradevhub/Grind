import type {
  Book,
  Dataset,
  FocusSession,
  GratitudeEntry,
  Habit,
  HabitEntry,
  ISODate,
  JournalEntry,
  Profile,
  ReadingSession,
  Task,
  WaterEntry,
} from '@/lib/types';
import { EMPTY_DATASET } from '@/lib/types';

export const USER = '11111111-1111-4111-8111-111111111111';
let counter = 0;
export function id(prefix = 'id'): string {
  counter += 1;
  return `${prefix}-${String(counter).padStart(4, '0')}`;
}

export function resetIds(): void {
  counter = 0;
}

const EPOCH = '2020-01-01T00:00:00.000Z';

export function habit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: id('habit'),
    user_id: USER,
    name: 'Habit',
    icon: 'circle',
    color: 'neutral',
    kind: 'binary',
    direction: 'at_least',
    target_value: null,
    unit: null,
    step: null,
    schedule: 'daily',
    days_of_week: [],
    weekly_target: null,
    special_kind: null,
    reminder_time: null,
    reminder_on: false,
    sort_order: 0,
    is_paused: false,
    is_archived: false,
    created_at: EPOCH,
    updated_at: EPOCH,
    ...overrides,
  };
}

export function entry(habitId: string, date: ISODate, overrides: Partial<HabitEntry> = {}): HabitEntry {
  return {
    id: id('entry'),
    user_id: USER,
    habit_id: habitId,
    date,
    value: 1,
    skipped: false,
    note: null,
    created_at: EPOCH,
    updated_at: EPOCH,
    ...overrides,
  };
}

export function water(date: ISODate, amount_ml: number, loggedAt = `${date}T09:00:00.000Z`): WaterEntry {
  return {
    id: id('water'),
    user_id: USER,
    date,
    amount_ml,
    logged_at: loggedAt,
    created_at: loggedAt,
  };
}

export function task(overrides: Partial<Task> = {}): Task {
  return {
    id: id('task'),
    user_id: USER,
    parent_id: null,
    category_id: null,
    title: 'Task',
    notes: null,
    priority: 0,
    due_date: null,
    completed_at: null,
    sort_order: 0,
    recur_kind: 'none',
    recur_interval: 1,
    recur_days: [],
    created_at: EPOCH,
    updated_at: EPOCH,
    ...overrides,
  };
}

export function gratitude(date: ISODate, position: number, text: string): GratitudeEntry {
  return {
    id: id('grat'),
    user_id: USER,
    date,
    position,
    text,
    created_at: EPOCH,
    updated_at: EPOCH,
  };
}

export function focus(date: ISODate, minutes: number, overrides: Partial<FocusSession> = {}): FocusSession {
  return {
    id: id('focus'),
    user_id: USER,
    date,
    started_at: `${date}T10:00:00.000Z`,
    ended_at: `${date}T11:00:00.000Z`,
    duration_seconds: minutes * 60,
    category: 'work',
    note: null,
    completed: true,
    created_at: EPOCH,
    updated_at: EPOCH,
    ...overrides,
  };
}

export function reading(date: ISODate, pages: number, bookId: string | null = null): ReadingSession {
  return {
    id: id('read'),
    user_id: USER,
    book_id: bookId,
    date,
    pages,
    minutes: 0,
    created_at: EPOCH,
  };
}

export function book(overrides: Partial<Book> = {}): Book {
  return {
    id: id('book'),
    user_id: USER,
    title: 'A Book',
    author: null,
    total_pages: 300,
    current_page: 0,
    status: 'reading',
    started_at: null,
    finished_at: null,
    sort_order: 0,
    created_at: EPOCH,
    updated_at: EPOCH,
    ...overrides,
  };
}

export function journal(date: ISODate, overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: id('journal'),
    user_id: USER,
    date,
    went_well: null,
    improve: null,
    feeling: null,
    mood: null,
    energy: null,
    created_at: EPOCH,
    updated_at: EPOCH,
    ...overrides,
  };
}

export function profile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: USER,
    display_name: 'Rudra',
    timezone: 'UTC',
    theme: 'system',
    week_starts_on: 1,
    show_daily_score: true,
    reduce_motion: false,
    onboarded_at: EPOCH,
    vacation_until: null,
    created_at: EPOCH,
    updated_at: EPOCH,
    ...overrides,
  };
}

export function dataset(overrides: Partial<Dataset> = {}): Dataset {
  return { ...EMPTY_DATASET, profile: profile(), ...overrides };
}
