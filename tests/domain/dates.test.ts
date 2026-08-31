import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  dateRange,
  dayOfWeek,
  daysBetween,
  endOfMonth,
  formatDuration,
  lastNDays,
  monthGrid,
  parseISODate,
  relativeDayLabel,
  startOfWeek,
  toISODate,
  weekDates,
  weekdayOrder,
} from '@/lib/domain/dates';

describe('parsing', () => {
  it('reads an ISO date as LOCAL midnight, not UTC', () => {
    // This is the bug the whole module exists to avoid: `new Date('2026-08-31')`
    // is UTC midnight, which is 31 Aug for London and 30 Aug for New York.
    const d = parseISODate('2026-08-31');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(7);
    expect(d.getDate()).toBe(31);
    expect(d.getHours()).toBe(0);
  });

  it('round-trips through toISODate', () => {
    expect(toISODate(parseISODate('2026-02-01'))).toBe('2026-02-01');
  });

  it('rejects malformed input rather than guessing', () => {
    expect(() => parseISODate('31/08/2026')).toThrow();
    expect(() => parseISODate('2026-8-1')).toThrow();
  });
});

describe('arithmetic', () => {
  it('adds days across a month boundary', () => {
    expect(addDays('2026-08-31', 1)).toBe('2026-09-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('adds days across a leap day', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('clamps month arithmetic instead of overflowing', () => {
    // 31 Jan + 1 month must be 28 Feb, never 3 March.
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-15', -1)).toBe('2026-02-15');
  });

  it('measures whole days between dates', () => {
    expect(daysBetween('2026-08-01', '2026-08-31')).toBe(30);
    expect(daysBetween('2026-08-31', '2026-08-01')).toBe(-30);
    expect(daysBetween('2026-08-31', '2026-08-31')).toBe(0);
  });

  it('measures a whole year correctly', () => {
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
    expect(daysBetween('2028-01-01', '2029-01-01')).toBe(366);
  });
});

describe('weeks', () => {
  it('starts the week on Monday by default', () => {
    // 2026-08-31 is a Monday.
    expect(dayOfWeek('2026-08-31')).toBe(1);
    expect(startOfWeek('2026-09-06')).toBe('2026-08-31');
    expect(startOfWeek('2026-08-31')).toBe('2026-08-31');
  });

  it('honours a Sunday week start', () => {
    expect(startOfWeek('2026-08-31', 0)).toBe('2026-08-30');
  });

  it('returns exactly seven dates for a week', () => {
    const week = weekDates('2026-09-03');
    expect(week).toHaveLength(7);
    expect(week[0]).toBe('2026-08-31');
    expect(week[6]).toBe('2026-09-06');
  });

  it('orders weekday headers from the configured start', () => {
    expect(weekdayOrder(1)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(weekdayOrder(0)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe('ranges', () => {
  it('is inclusive at both ends', () => {
    expect(dateRange('2026-08-30', '2026-09-01')).toEqual(['2026-08-30', '2026-08-31', '2026-09-01']);
  });

  it('returns nothing for a reversed range', () => {
    expect(dateRange('2026-09-01', '2026-08-30')).toEqual([]);
  });

  it('lastNDays includes today and counts backwards', () => {
    const days = lastNDays('2026-08-31', 7);
    expect(days).toHaveLength(7);
    expect(days[6]).toBe('2026-08-31');
    expect(days[0]).toBe('2026-08-25');
  });

  it('finds the end of a month', () => {
    expect(endOfMonth('2026-02-10')).toBe('2026-02-28');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(endOfMonth('2026-08-01')).toBe('2026-08-31');
  });
});

describe('month grid', () => {
  it('always emits six whole weeks so the calendar never changes height', () => {
    for (const iso of ['2026-01-15', '2026-02-15', '2026-08-15', '2027-05-15']) {
      const grid = monthGrid(iso);
      expect(grid).toHaveLength(42);
      expect(dayOfWeek(grid[0] as string)).toBe(1);
    }
  });

  it('contains every day of the target month', () => {
    const grid = new Set(monthGrid('2026-02-10'));
    for (const d of dateRange('2026-02-01', '2026-02-28')) expect(grid.has(d)).toBe(true);
  });
});

describe('labels', () => {
  it('names nearby days in words', () => {
    expect(relativeDayLabel('2026-08-31', '2026-08-31')).toBe('Today');
    expect(relativeDayLabel('2026-08-30', '2026-08-31')).toBe('Yesterday');
    expect(relativeDayLabel('2026-09-01', '2026-08-31')).toBe('Tomorrow');
    expect(relativeDayLabel('2026-09-05', '2026-08-31')).toBe('5 Sep');
  });

  it('formats durations the way a person would say them', () => {
    expect(formatDuration(0)).toBe('0s');
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(60 * 45)).toBe('45m');
    expect(formatDuration(3600)).toBe('1h');
    expect(formatDuration(3600 + 20 * 60)).toBe('1h 20m');
  });
});
