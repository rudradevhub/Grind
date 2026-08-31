/**
 * Database row shapes.
 *
 * Hand-written rather than generated so the domain layer has zero build-step
 * dependencies and stays readable. They mirror supabase/migrations/0001_schema.sql
 * exactly; if you change the schema, change these in the same commit.
 */

export type Theme = 'light' | 'dark' | 'system';
export type HabitKind = 'binary' | 'quantity' | 'avoid';
export type HabitDirection = 'at_least' | 'at_most';
export type HabitSchedule = 'daily' | 'days_of_week' | 'weekly';
/**
 * Habits whose daily value is derived from a sub-tracker rather than typed in.
 * See supabase/migrations/0001_schema.sql for the mapping.
 */
export type DerivedKind = 'water' | 'gratitude' | 'reading' | 'focus';
export type SpecialKind = DerivedKind | null;
export const DERIVED_KINDS: readonly DerivedKind[] = ['water', 'gratitude', 'reading', 'focus'];
export type TaskRecurKind = 'none' | 'daily' | 'weekly' | 'monthly';
export type FocusCategory = 'college' | 'work' | 'personal' | 'other';
export type BookStatus = 'want' | 'reading' | 'completed';
export type GoalStatus = 'active' | 'done' | 'archived';
export type ReminderKind = 'habit' | 'water' | 'journal' | 'review';

/** An ISO local date, `YYYY-MM-DD`. Never a timestamp — see lib/domain/dates. */
export type ISODate = string;

export interface Profile {
  id: string;
  display_name: string | null;
  timezone: string;
  theme: Theme;
  week_starts_on: number;
  show_daily_score: boolean;
  reduce_motion: boolean;
  onboarded_at: string | null;
  vacation_until: ISODate | null;
  created_at: string;
  updated_at: string;
}

export interface Habit {
  id: string;
  user_id: string;
  name: string;
  icon: string;
  color: string;
  kind: HabitKind;
  direction: HabitDirection;
  target_value: number | null;
  unit: string | null;
  step: number | null;
  schedule: HabitSchedule;
  days_of_week: number[];
  weekly_target: number | null;
  special_kind: SpecialKind;
  reminder_time: string | null;
  reminder_on: boolean;
  sort_order: number;
  is_paused: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface HabitEntry {
  id: string;
  user_id: string;
  habit_id: string;
  date: ISODate;
  value: number | null;
  skipped: boolean;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface WaterEntry {
  id: string;
  user_id: string;
  date: ISODate;
  amount_ml: number;
  logged_at: string;
  created_at: string;
}

export interface TaskCategory {
  id: string;
  user_id: string;
  name: string;
  color: string;
  sort_order: number;
  created_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  parent_id: string | null;
  category_id: string | null;
  title: string;
  notes: string | null;
  priority: number;
  due_date: ISODate | null;
  completed_at: string | null;
  sort_order: number;
  recur_kind: TaskRecurKind;
  recur_interval: number;
  recur_days: number[];
  created_at: string;
  updated_at: string;
}

export interface Goal {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  deadline: ISODate | null;
  status: GoalStatus;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface GoalLink {
  id: string;
  user_id: string;
  goal_id: string;
  habit_id: string | null;
  task_id: string | null;
  created_at: string;
}

export interface JournalEntry {
  id: string;
  user_id: string;
  date: ISODate;
  went_well: string | null;
  improve: string | null;
  feeling: string | null;
  mood: number | null;
  energy: number | null;
  created_at: string;
  updated_at: string;
}

export interface GratitudeEntry {
  id: string;
  user_id: string;
  date: ISODate;
  position: number;
  text: string;
  created_at: string;
  updated_at: string;
}

export interface FocusSession {
  id: string;
  user_id: string;
  date: ISODate;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  category: FocusCategory;
  note: string | null;
  completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Book {
  id: string;
  user_id: string;
  title: string;
  author: string | null;
  total_pages: number | null;
  current_page: number;
  status: BookStatus;
  started_at: ISODate | null;
  finished_at: ISODate | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ReadingSession {
  id: string;
  user_id: string;
  book_id: string | null;
  date: ISODate;
  pages: number;
  minutes: number;
  created_at: string;
}

export interface Reminder {
  id: string;
  user_id: string;
  kind: ReminderKind;
  habit_id: string | null;
  label: string;
  time: string;
  days: number[];
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

/** The complete client-side dataset. Kept in one object so it can be cached, * diffed and persisted as a single unit. */
export interface Dataset {
  profile: Profile | null;
  habits: Habit[];
  habitEntries: HabitEntry[];
  waterEntries: WaterEntry[];
  tasks: Task[];
  taskCategories: TaskCategory[];
  goals: Goal[];
  goalLinks: GoalLink[];
  journalEntries: JournalEntry[];
  gratitudeEntries: GratitudeEntry[];
  focusSessions: FocusSession[];
  books: Book[];
  readingSessions: ReadingSession[];
  reminders: Reminder[];
}

export const EMPTY_DATASET: Dataset = {
  profile: null,
  habits: [],
  habitEntries: [],
  waterEntries: [],
  tasks: [],
  taskCategories: [],
  goals: [],
  goalLinks: [],
  journalEntries: [],
  gratitudeEntries: [],
  focusSessions: [],
  books: [],
  readingSessions: [],
  reminders: [],
};

/** Table names that participate in the sync layer, in dependency order. */
export const SYNC_TABLES = [
  'habits',
  'task_categories',
  'tasks',
  'goals',
  'goal_links',
  'habit_entries',
  'water_entries',
  'journal_entries',
  'gratitude_entries',
  'focus_sessions',
  'books',
  'reading_sessions',
  'reminders',
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];
