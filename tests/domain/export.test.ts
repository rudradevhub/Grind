import { describe, expect, it } from 'vitest';
import { habitHistoryCSV, journalCSV, toCSV } from '@/lib/domain/export';
import { dataset, entry, gratitude, habit, journal } from '../factories';

describe('CSV escaping', () => {
  it('quotes values containing commas, quotes or newlines', () => {
    const csv = toCSV([{ a: 'x,y', b: 'he said "hi"', c: 'line1\nline2' }]);
    expect(csv).toContain('"x,y"');
    expect(csv).toContain('"he said ""hi"""');
    expect(csv).toContain('"line1\nline2"');
  });

  it('neutralises spreadsheet formula injection', () => {
    // A journal entry starting with = would otherwise execute on open in Excel.
    const csv = toCSV([{ note: '=1+1' }, { note: '+SUM(A1)' }, { note: '@import' }, { note: '-2' }]);
    expect(csv).toContain("'=1+1");
    expect(csv).toContain("'+SUM(A1)");
    expect(csv).toContain("'@import");
    expect(csv).toContain("'-2");
  });

  it('leaves ordinary values untouched', () => {
    expect(toCSV([{ a: 'hello', b: 42 }])).toBe('a,b\nhello,42\n');
  });

  it('returns nothing for an empty set rather than a stray header', () => {
    expect(toCSV([])).toBe('');
  });

  it('renders null and undefined as empty cells', () => {
    expect(toCSV([{ a: null, b: undefined, c: 0 }])).toBe('a,b,c\n,,0\n');
  });
});

describe('habit history', () => {
  it('denormalises the habit name so the file is readable alone', () => {
    const pray = habit({ name: 'Pray' });
    const data = dataset({
      habits: [pray],
      habitEntries: [entry(pray.id, '2026-08-30', { value: 1 }), entry(pray.id, '2026-08-29', { value: 1 })],
    });
    const csv = habitHistoryCSV(data);
    expect(csv.split('\n')[0]).toBe('date,habit,value,skipped,note');
    // Sorted oldest first.
    expect(csv.split('\n')[1]).toContain('2026-08-29,Pray,1,no,');
  });

  it('survives an entry whose habit was deleted', () => {
    const data = dataset({ habits: [], habitEntries: [entry('gone', '2026-08-30', { value: 1 })] });
    expect(habitHistoryCSV(data)).toContain('Deleted habit');
  });
});

describe('journal export', () => {
  it('merges gratitude lines and reflection onto one row per day', () => {
    const data = dataset({
      journalEntries: [journal('2026-08-30', { went_well: 'Gym', mood: 4 })],
      gratitudeEntries: [gratitude('2026-08-30', 1, 'Coffee'), gratitude('2026-08-30', 2, 'Family')],
    });
    const csv = journalCSV(data);
    const row = csv.split('\n')[1] ?? '';
    expect(row).toContain('2026-08-30');
    expect(row).toContain('Coffee');
    expect(row).toContain('Family');
    expect(row).toContain('Gym');
    expect(row).toContain('4');
  });
});
