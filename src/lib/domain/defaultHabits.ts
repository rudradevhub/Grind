/**
 * The starter habit catalogue offered during onboarding.
 *
 * These are a *suggestion*, not a fixture. They are inserted as ordinary rows
 * owned by the account that picked them, and are editable and deletable like any
 * other habit. Nothing in the app reads a habit by name — behaviour is driven by
 * `kind`, `direction`, `schedule` and `special_kind`, so renaming "Gym" to
 * "Training" changes nothing but the label.
 */

import type { HabitDirection, HabitKind, HabitSchedule, SpecialKind } from '@/lib/types';

export interface HabitTemplate {
  key: string;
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
  /** Preselected in the onboarding picker. */
  recommended: boolean;
  hint: string;
}

function t(partial: Partial<HabitTemplate> & Pick<HabitTemplate, 'key' | 'name' | 'icon'>): HabitTemplate {
  return {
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
    recommended: true,
    hint: '',
    ...partial,
  };
}

export const DEFAULT_HABITS: HabitTemplate[] = [
  t({
    key: 'pray',
    name: 'Pray / Connect with God',
    icon: 'sparkles',
    color: 'violet',
    hint: 'One tap when done',
  }),
  t({
    key: 'sleep',
    name: 'Sleep at least 7 hours',
    icon: 'moon',
    color: 'indigo',
    kind: 'quantity',
    direction: 'at_least',
    target_value: 420,
    unit: 'min',
    step: 15,
    hint: 'Log hours slept',
  }),
  t({
    key: 'instagram',
    name: 'Instagram under 25 minutes',
    icon: 'smartphone',
    color: 'rose',
    kind: 'quantity',
    direction: 'at_most',
    target_value: 25,
    unit: 'min',
    step: 5,
    hint: 'Typed in from your phone Screen Time',
  }),
  t({
    key: 'gym',
    name: 'Gym',
    icon: 'dumbbell',
    color: 'orange',
    schedule: 'weekly',
    weekly_target: 6,
    hint: '6 times a week, any days',
  }),
  t({
    key: 'water',
    name: 'Drink 4 litres of water',
    icon: 'droplets',
    color: 'sky',
    kind: 'quantity',
    direction: 'at_least',
    target_value: 4000,
    unit: 'ml',
    step: 250,
    special_kind: 'water',
    hint: 'Quick-add buttons on the dashboard',
  }),
  t({ key: 'junk', name: 'No junk food', icon: 'pizza', color: 'amber', kind: 'avoid' }),
  t({ key: 'alcohol', name: 'No alcohol', icon: 'wine', color: 'rose', kind: 'avoid' }),
  t({
    key: 'gratitude',
    name: 'Write 3 things I am grateful for',
    icon: 'heart',
    color: 'emerald',
    kind: 'quantity',
    direction: 'at_least',
    target_value: 3,
    unit: '',
    step: 1,
    special_kind: 'gratitude',
    hint: 'Completes itself from the journal',
  }),
  t({ key: 'smoking', name: 'No smoking', icon: 'cigarette', color: 'neutral', kind: 'avoid' }),
  t({ key: 'phone-eating', name: 'No phone while eating', icon: 'utensils', color: 'teal', kind: 'avoid' }),
  t({ key: 'porn', name: 'No porn', icon: 'shield', color: 'neutral', kind: 'avoid' }),
  t({
    key: 'productive',
    name: 'Productive work',
    icon: 'timer',
    color: 'blue',
    kind: 'quantity',
    direction: 'at_least',
    target_value: 120,
    unit: 'min',
    step: 15,
    special_kind: 'focus',
    hint: 'Fills from your focus sessions',
  }),
  t({ key: 'college', name: 'College work', icon: 'graduation-cap', color: 'blue' }),
  t({
    key: 'reading',
    name: 'Read books',
    icon: 'book-open',
    color: 'emerald',
    kind: 'quantity',
    direction: 'at_least',
    target_value: 20,
    unit: 'pages',
    step: 5,
    special_kind: 'reading',
    hint: 'Fills from your reading tracker',
  }),
];

/** Goal suggestions offered on the last onboarding screen. */
export interface GoalTemplate {
  key: string;
  name: string;
  description: string;
  habitKeys: string[];
}

export const DEFAULT_GOALS: GoalTemplate[] = [
  {
    key: 'body',
    name: 'Build my body',
    description: 'Train consistently, sleep properly, eat clean.',
    habitKeys: ['gym', 'water', 'sleep', 'junk'],
  },
  {
    key: 'college',
    name: 'Get my grades up',
    description: 'Show up for college work every day.',
    habitKeys: ['college', 'productive'],
  },
  {
    key: 'discipline',
    name: 'Become more disciplined',
    description: 'Keep the promises I make to myself.',
    habitKeys: ['pray', 'instagram', 'porn', 'smoking'],
  },
  {
    key: 'reading',
    name: 'Read 12 books this year',
    description: 'A few pages every day adds up.',
    habitKeys: ['reading'],
  },
];

export const HABIT_COLORS = [
  'neutral',
  'rose',
  'orange',
  'amber',
  'emerald',
  'teal',
  'sky',
  'blue',
  'indigo',
  'violet',
] as const;

export type HabitColor = (typeof HABIT_COLORS)[number];

export function isHabitColor(value: string): value is HabitColor {
  return (HABIT_COLORS as readonly string[]).includes(value);
}
