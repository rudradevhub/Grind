/**
 * Data export.
 *
 * The user should never feel locked in, so everything they have entered can be
 * taken out in a format something else can read. JSON is the complete, faithful
 * copy; CSV covers the tables people actually want in a spreadsheet.
 */

import type { Dataset } from '@/lib/types';
import { todayISO } from './dates';

export interface ExportBundle {
  format: 'grind-export';
  version: 1;
  exportedAt: string;
  data: Dataset;
}

export function buildExport(data: Dataset): ExportBundle {
  return {
    format: 'grind-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
}

/**
 * RFC 4180 escaping.
 *
 * The leading-character guard is deliberate: a value beginning with `=`, `+`,
 * `-` or `@` is executed as a formula when the file is opened in Excel or
 * Sheets. Prefixing a quote neutralises that without changing what the user
 * sees, which matters because journal text is arbitrary user input.
 */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function toCSV(rows: Record<string, unknown>[], columns?: string[]): string {
  if (rows.length === 0) return '';
  const keys = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const header = keys.map(csvCell).join(',');
  const body = rows.map((row) => keys.map((k) => csvCell(row[k])).join(',')).join('\n');
  return `${header}\n${body}\n`;
}

/**
 * A single denormalised sheet of habit history — habit name alongside each day,
 * because a CSV of foreign keys is useless in a spreadsheet.
 */
export function habitHistoryCSV(data: Dataset): string {
  const names = new Map(data.habits.map((h) => [h.id, h.name]));
  const rows = data.habitEntries
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((entry) => ({
      date: entry.date,
      habit: names.get(entry.habit_id) ?? 'Deleted habit',
      value: entry.value ?? '',
      skipped: entry.skipped ? 'yes' : 'no',
      note: entry.note ?? '',
    }));
  return toCSV(rows, ['date', 'habit', 'value', 'skipped', 'note']);
}

export function waterCSV(data: Dataset): string {
  const rows = data.waterEntries
    .slice()
    .sort((a, b) => a.logged_at.localeCompare(b.logged_at))
    .map((entry) => ({ date: entry.date, logged_at: entry.logged_at, amount_ml: entry.amount_ml }));
  return toCSV(rows, ['date', 'logged_at', 'amount_ml']);
}

export function tasksCSV(data: Dataset): string {
  const categories = new Map(data.taskCategories.map((c) => [c.id, c.name]));
  const rows = data.tasks.map((task) => ({
    title: task.title,
    category: task.category_id ? (categories.get(task.category_id) ?? '') : '',
    due_date: task.due_date ?? '',
    priority: task.priority,
    completed_at: task.completed_at ?? '',
    notes: task.notes ?? '',
    recurring: task.recur_kind,
  }));
  return toCSV(rows, ['title', 'category', 'due_date', 'priority', 'completed_at', 'recurring', 'notes']);
}

export function journalCSV(data: Dataset): string {
  const gratitude = new Map<string, string[]>();
  for (const g of data.gratitudeEntries) {
    const list = gratitude.get(g.date) ?? [];
    list.push(g.text);
    gratitude.set(g.date, list);
  }

  const dates = new Set([...data.journalEntries.map((j) => j.date), ...gratitude.keys()]);
  const rows = [...dates]
    .sort()
    .map((date) => {
      const entry = data.journalEntries.find((j) => j.date === date);
      const thanks = gratitude.get(date) ?? [];
      return {
        date,
        gratitude_1: thanks[0] ?? '',
        gratitude_2: thanks[1] ?? '',
        gratitude_3: thanks[2] ?? '',
        went_well: entry?.went_well ?? '',
        improve: entry?.improve ?? '',
        feeling: entry?.feeling ?? '',
        mood: entry?.mood ?? '',
        energy: entry?.energy ?? '',
      };
    });
  return toCSV(rows);
}

/** Triggers a browser download without ever touching the network. */
export function downloadFile(filename: string, contents: string, mime: string): void {
  const blob = new Blob([contents], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoke on the next tick; revoking synchronously cancels the download in Safari.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportFilename(extension: string, label = 'grind'): string {
  const stamp = todayISO();
  return `${label}-${stamp}.${extension}`;
}
