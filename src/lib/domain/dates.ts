/**
 * Local-date arithmetic.
 *
 * The whole app reasons in *local calendar days*, never in timestamps. "Did I
 * pray today?" is a question about the wall clock in front of the user, so a
 * habit entry is keyed on a plain `YYYY-MM-DD` string.
 *
 * Everything here avoids `new Date('2026-08-31')` on purpose: that form is
 * parsed as UTC midnight by spec, which silently shifts the day backwards for
 * anyone west of Greenwich. Strings are split and fed to the numeric Date
 * constructor, which is local by definition.
 */

import type { ISODate } from '@/lib/types';

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isISODate(value: unknown): value is ISODate {
  return typeof value === 'string' && ISO_RE.test(value);
}

/** Local midnight for an ISO date string. Throws on malformed input. */
export function parseISODate(iso: ISODate): Date {
  const m = ISO_RE.exec(iso);
  if (!m) throw new Error(`Not an ISO date: ${iso}`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** The local calendar day of a Date, as `YYYY-MM-DD`. */
export function toISODate(date: Date): ISODate {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function addMonths(iso: ISODate, months: number): ISODate {
  const d = parseISODate(iso);
  const targetMonth = d.getMonth() + months;
  // Clamp the day so 31 Jan + 1 month lands on 28/29 Feb rather than 3 March.
  const probe = new Date(d.getFullYear(), targetMonth, 1);
  const lastDay = new Date(probe.getFullYear(), probe.getMonth() + 1, 0).getDate();
  probe.setDate(Math.min(d.getDate(), lastDay));
  return toISODate(probe);
}

/** Whole days from `a` to `b`. Positive when `b` is later. */
export function daysBetween(a: ISODate, b: ISODate): number {
  const ms = parseISODate(b).getTime() - parseISODate(a).getTime();
  // Round rather than floor: a DST transition makes one of these 23 or 25 hours.
  return Math.round(ms / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(iso: ISODate): number {
  return parseISODate(iso).getDay();
}

export function startOfWeek(iso: ISODate, weekStartsOn = 1): ISODate {
  const dow = dayOfWeek(iso);
  const delta = (dow - weekStartsOn + 7) % 7;
  return addDays(iso, -delta);
}

export function endOfWeek(iso: ISODate, weekStartsOn = 1): ISODate {
  return addDays(startOfWeek(iso, weekStartsOn), 6);
}

export function startOfMonth(iso: ISODate): ISODate {
  const d = parseISODate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth(), 1));
}

export function endOfMonth(iso: ISODate): ISODate {
  const d = parseISODate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

/** Inclusive list of dates from `from` to `to`. Empty when `to` precedes `from`. */
export function dateRange(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  const total = daysBetween(from, to);
  if (total < 0) return out;
  for (let i = 0; i <= total; i++) out.push(addDays(from, i));
  return out;
}

/** The 7 dates of the week containing `iso`. */
export function weekDates(iso: ISODate, weekStartsOn = 1): ISODate[] {
  const start = startOfWeek(iso, weekStartsOn);
  return dateRange(start, addDays(start, 6));
}

/** The last `n` days ending at (and including) `iso`. */
export function lastNDays(iso: ISODate, n: number): ISODate[] {
  return dateRange(addDays(iso, -(n - 1)), iso);
}

/**
 * A full month grid padded to whole weeks, so a calendar renders as clean rows
 * without the caller doing offset maths.
 */
export function monthGrid(iso: ISODate, weekStartsOn = 1): ISODate[] {
  const first = startOfMonth(iso);
  const last = endOfMonth(iso);
  const gridStart = startOfWeek(first, weekStartsOn);
  let gridEnd = endOfWeek(last, weekStartsOn);
  // Always emit whole weeks; pad to 6 rows so the grid does not jump height
  // month to month, which is visually jarring when paging quickly.
  while (daysBetween(gridStart, gridEnd) < 41) gridEnd = addDays(gridEnd, 7);
  return dateRange(gridStart, gridEnd);
}

// -----------------------------------------------------------------------------
// Formatting
// -----------------------------------------------------------------------------

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAY_NARROW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export function weekdayShort(dow: number): string {
  return WEEKDAY_SHORT[((dow % 7) + 7) % 7] ?? '';
}

export function weekdayNarrow(dow: number): string {
  return WEEKDAY_NARROW[((dow % 7) + 7) % 7] ?? '';
}

export function monthName(iso: ISODate): string {
  return MONTH_LONG[parseISODate(iso).getMonth()] ?? '';
}

/** e.g. "Monday, 31 August". */
export function formatLongDate(iso: ISODate): string {
  const d = parseISODate(iso);
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()];
  return `${weekday}, ${d.getDate()} ${MONTH_LONG[d.getMonth()]}`;
}

/** e.g. "31 Aug". */
export function formatShortDate(iso: ISODate): string {
  const d = parseISODate(iso);
  return `${d.getDate()} ${(MONTH_LONG[d.getMonth()] ?? '').slice(0, 3)}`;
}

/** "Today" / "Yesterday" / "Tomorrow", else a short date. */
export function relativeDayLabel(iso: ISODate, today: ISODate = todayISO()): string {
  const diff = daysBetween(today, iso);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return formatShortDate(iso);
}

/** Ordered weekday indices for a calendar header honouring the week start. */
export function weekdayOrder(weekStartsOn = 1): number[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => (i + weekStartsOn) % 7);
}

// -----------------------------------------------------------------------------
// Clock
// -----------------------------------------------------------------------------

/** `HH:MM` in local time. */
export function toLocalTime(date: Date = new Date()): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Renders a `HH:MM[:SS]` database time as `08:20`. */
export function formatDbTime(time: string): string {
  return time.slice(0, 5);
}

/** "morning" | "afternoon" | "evening" — drives the dashboard greeting. */
export function partOfDay(now: Date = new Date()): 'morning' | 'afternoon' | 'evening' {
  const h = now.getHours();
  if (h < 12) return 'morning';
  if (h < 18) return 'afternoon';
  return 'evening';
}

/** Seconds rendered as `1h 20m`, `45m`, or `30s`. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

/** Minutes rendered as `7h 30m`. Used for sleep and productive-work targets. */
export function formatMinutes(totalMinutes: number): string {
  return formatDuration(Math.round(totalMinutes) * 60);
}

/** `MM:SS` for the focus timer readout. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
