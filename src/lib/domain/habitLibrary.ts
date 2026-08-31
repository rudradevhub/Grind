/**
 * The habit library.
 *
 * The brief behind this app is that starting is the hard part, and that tools
 * like Notion make it harder by handing you a blank canvas and infinite
 * options. Configuration paralysis is a real failure mode: the person who wants
 * to drink more water should not have to decide on a unit, a target, a
 * direction and a schedule before they can begin.
 *
 * So the primary way to add a habit is to *pick* one. Every entry here is fully
 * configured and one tap away, and everything remains editable afterwards —
 * choosing from a list is a starting point, not a cage.
 */

import type { HabitTemplate } from './defaultHabits';

export interface LibraryCategory {
  key: string;
  name: string;
  blurb: string;
  habits: HabitTemplate[];
}

function h(partial: Partial<HabitTemplate> & Pick<HabitTemplate, 'key' | 'name' | 'icon'>): HabitTemplate {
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
    recommended: false,
    hint: '',
    ...partial,
  };
}

export const LIBRARY: LibraryCategory[] = [
  {
    key: 'body',
    name: 'Body',
    blurb: 'Move, sleep, eat, recover.',
    habits: [
      h({ key: 'lib-gym', name: 'Gym', icon: 'dumbbell', color: 'orange', schedule: 'weekly', weekly_target: 4, hint: '4× a week' }),
      h({ key: 'lib-walk', name: 'Walk 30 minutes', icon: 'footprints', color: 'emerald', kind: 'quantity', target_value: 30, unit: 'min', step: 10 }),
      h({ key: 'lib-steps', name: '10,000 steps', icon: 'footprints', color: 'teal', kind: 'quantity', target_value: 10000, unit: '', step: 1000 }),
      h({ key: 'lib-stretch', name: 'Stretch', icon: 'leaf', color: 'emerald' }),
      h({ key: 'lib-sleep', name: 'Sleep 7 hours', icon: 'moon', color: 'indigo', kind: 'quantity', target_value: 420, unit: 'min', step: 15 }),
      h({ key: 'lib-water', name: 'Drink 3 litres of water', icon: 'droplets', color: 'sky', kind: 'quantity', target_value: 3000, unit: 'ml', step: 250, special_kind: 'water', hint: 'Quick-add buttons on the dashboard' }),
      h({ key: 'lib-junk', name: 'No junk food', icon: 'pizza', color: 'amber', kind: 'avoid' }),
      h({ key: 'lib-sugar', name: 'No added sugar', icon: 'pizza', color: 'rose', kind: 'avoid' }),
      h({ key: 'lib-alcohol', name: 'No alcohol', icon: 'wine', color: 'rose', kind: 'avoid' }),
      h({ key: 'lib-smoke', name: 'No smoking', icon: 'cigarette', color: 'neutral', kind: 'avoid' }),
      h({ key: 'lib-protein', name: 'Hit my protein', icon: 'salad', color: 'emerald' }),
      h({ key: 'lib-cold', name: 'Cold shower', icon: 'droplets', color: 'sky' }),
    ],
  },
  {
    key: 'mind',
    name: 'Mind',
    blurb: 'Attention, calm, perspective.',
    habits: [
      h({ key: 'lib-pray', name: 'Pray / connect with God', icon: 'sparkles', color: 'violet' }),
      h({ key: 'lib-meditate', name: 'Meditate 10 minutes', icon: 'brain', color: 'violet', kind: 'quantity', target_value: 10, unit: 'min', step: 5 }),
      h({ key: 'lib-gratitude', name: 'Write 3 things I am grateful for', icon: 'heart', color: 'emerald', kind: 'quantity', target_value: 3, unit: '', step: 1, special_kind: 'gratitude', hint: 'Completes itself from the journal' }),
      h({ key: 'lib-journal', name: 'Journal', icon: 'pen-line', color: 'amber' }),
      h({ key: 'lib-read', name: 'Read 20 pages', icon: 'book-open', color: 'emerald', kind: 'quantity', target_value: 20, unit: 'pages', step: 5, special_kind: 'reading', hint: 'Fills from your reading tracker' }),
      h({ key: 'lib-sunlight', name: 'Get sunlight early', icon: 'sun', color: 'amber' }),
      h({ key: 'lib-music', name: 'Practise an instrument', icon: 'music', color: 'indigo', kind: 'quantity', target_value: 20, unit: 'min', step: 10 }),
    ],
  },
  {
    key: 'discipline',
    name: 'Discipline',
    blurb: 'The promises that are hardest to keep.',
    habits: [
      h({ key: 'lib-insta', name: 'Instagram under 25 minutes', icon: 'smartphone', color: 'rose', kind: 'quantity', direction: 'at_most', target_value: 25, unit: 'min', step: 5, hint: 'Typed in from your phone Screen Time' }),
      h({ key: 'lib-screen', name: 'Screen time under 2 hours', icon: 'smartphone', color: 'rose', kind: 'quantity', direction: 'at_most', target_value: 120, unit: 'min', step: 15 }),
      h({ key: 'lib-porn', name: 'No porn', icon: 'shield', color: 'neutral', kind: 'avoid' }),
      h({ key: 'lib-phone-bed', name: 'No phone in bed', icon: 'smartphone', color: 'indigo', kind: 'avoid' }),
      h({ key: 'lib-phone-eat', name: 'No phone while eating', icon: 'utensils', color: 'teal', kind: 'avoid' }),
      h({ key: 'lib-wake', name: 'Up before 7am', icon: 'sun', color: 'amber' }),
      h({ key: 'lib-nosnooze', name: 'No snoozing the alarm', icon: 'zap', color: 'orange', kind: 'avoid' }),
      h({ key: 'lib-bed', name: 'In bed by midnight', icon: 'moon', color: 'indigo' }),
    ],
  },
  {
    key: 'work',
    name: 'Work & study',
    blurb: 'Deep work, college, side projects.',
    habits: [
      h({ key: 'lib-focus', name: 'Productive work', icon: 'timer', color: 'blue', kind: 'quantity', target_value: 120, unit: 'min', step: 15, special_kind: 'focus', hint: 'Fills from your focus sessions' }),
      h({ key: 'lib-college', name: 'College work', icon: 'graduation-cap', color: 'blue' }),
      h({ key: 'lib-deepwork', name: 'One deep work block', icon: 'brain', color: 'indigo' }),
      h({ key: 'lib-inbox', name: 'Clear my inbox', icon: 'check', color: 'neutral', schedule: 'days_of_week', days_of_week: [1, 2, 3, 4, 5] }),
      h({ key: 'lib-plan', name: 'Plan tomorrow', icon: 'pen-line', color: 'amber' }),
      h({ key: 'lib-side', name: 'Work on my side project', icon: 'zap', color: 'orange', schedule: 'weekly', weekly_target: 3, hint: '3× a week' }),
    ],
  },
  {
    key: 'life',
    name: 'Life & people',
    blurb: 'Home, money, the people who matter.',
    habits: [
      h({ key: 'lib-tidy', name: 'Tidy for 10 minutes', icon: 'leaf', color: 'teal', kind: 'quantity', target_value: 10, unit: 'min', step: 5 }),
      h({ key: 'lib-cook', name: 'Cook at home', icon: 'utensils', color: 'amber' }),
      h({ key: 'lib-call', name: 'Call family', icon: 'heart', color: 'rose', schedule: 'weekly', weekly_target: 2, hint: '2× a week' }),
      h({ key: 'lib-spend', name: 'No impulse spending', icon: 'wallet', color: 'emerald', kind: 'avoid' }),
      h({ key: 'lib-budget', name: 'Log my spending', icon: 'wallet', color: 'teal' }),
      h({ key: 'lib-outside', name: 'Go outside', icon: 'sun', color: 'amber' }),
    ],
  },
];

export const LIBRARY_HABITS: HabitTemplate[] = LIBRARY.flatMap((c) => c.habits);

/** Case-insensitive search across the whole library. */
export function searchLibrary(query: string): HabitTemplate[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return LIBRARY_HABITS.filter((t) => t.name.toLowerCase().includes(q)).slice(0, 12);
}

/**
 * Whether a template is already on the user's list.
 *
 * Matched on name rather than key, because a template that was added and then
 * renamed should not reappear as "not yet added" — and because the same habit
 * can be reached from both onboarding and the library under different keys.
 */
export function isAlreadyAdded(template: HabitTemplate, existingNames: Set<string>): boolean {
  return existingNames.has(template.name.trim().toLowerCase());
}
