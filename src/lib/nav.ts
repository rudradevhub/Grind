import {
  BarChart3,
  BookOpen,
  CalendarDays,
  House,
  ListTodo,
  Repeat2,
  Settings,
  Sparkles,
  Target,
  Timer,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the mobile tab bar. Five is the practical maximum. */
  primary?: boolean;
}

/**
 * One navigation model for both layouts.
 *
 * The mobile tab bar shows the five `primary` destinations and folds the rest
 * into "More"; the desktop sidebar shows everything. Deriving both from one list
 * is what stops the two from drifting apart as pages are added.
 */
export const NAV: NavItem[] = [
  { href: '/', label: 'Today', icon: House, primary: true },
  { href: '/tasks', label: 'Tasks', icon: ListTodo, primary: true },
  { href: '/habits', label: 'Habits', icon: Repeat2, primary: true },
  { href: '/insights', label: 'Insights', icon: BarChart3, primary: true },
  { href: '/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/goals', label: 'Goals', icon: Target },
  { href: '/focus', label: 'Focus', icon: Timer },
  { href: '/reading', label: 'Reading', icon: BookOpen },
  { href: '/review', label: 'Weekly review', icon: Sparkles },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export const PRIMARY_NAV = NAV.filter((n) => n.primary);
export const SECONDARY_NAV = NAV.filter((n) => !n.primary);

export function isActivePath(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
