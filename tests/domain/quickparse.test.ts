import { describe, expect, it } from 'vitest';
import { parseQuickEntry } from '@/lib/domain/quickparse';

describe('water', () => {
  it('reads millilitres', () => {
    expect(parseQuickEntry('500ml')).toMatchObject({ kind: 'water', ml: 500 });
    expect(parseQuickEntry('drink 750 ml')).toMatchObject({ kind: 'water', ml: 750 });
  });

  it('converts litres', () => {
    expect(parseQuickEntry('2l')).toMatchObject({ kind: 'water', ml: 2000 });
    expect(parseQuickEntry('drank 1.5 litres')).toMatchObject({ kind: 'water', ml: 1500 });
  });

  it('accepts a comma decimal separator', () => {
    expect(parseQuickEntry('1,5 l')).toMatchObject({ kind: 'water', ml: 1500 });
  });

  it('rejects implausible volumes rather than logging them', () => {
    expect(parseQuickEntry('50 litres').kind).toBe('task');
  });
});

describe('reading', () => {
  it('reads pages', () => {
    expect(parseQuickEntry('read 20 pages')).toMatchObject({ kind: 'reading', pages: 20 });
    expect(parseQuickEntry('18 pages')).toMatchObject({ kind: 'reading', pages: 18 });
  });

  it('handles the singular', () => {
    expect(parseQuickEntry('1 page')).toMatchObject({ kind: 'reading', pages: 1, label: '1 page' });
  });
});

describe('focus', () => {
  it('needs a verb, not just a duration', () => {
    // "45 min" alone is far more likely to be a task title than a logged session.
    expect(parseQuickEntry('45 min').kind).toBe('task');
    expect(parseQuickEntry('study physics for 45 minutes')).toMatchObject({ kind: 'focus', minutes: 45 });
  });

  it('converts hours', () => {
    expect(parseQuickEntry('focus 1h')).toMatchObject({ kind: 'focus', minutes: 60 });
    expect(parseQuickEntry('worked 1.5 hours')).toMatchObject({ kind: 'focus', minutes: 90 });
  });
});

describe('fallback', () => {
  it('treats anything ambiguous as a task', () => {
    expect(parseQuickEntry('Buy gym shoes')).toEqual({ kind: 'task', title: 'Buy gym shoes' });
  });

  it('does not mistake a shopping list for a water log', () => {
    // The killer case: a volume mentioned mid-sentence is not a drink.
    expect(parseQuickEntry('buy 2 litres of milk').kind).toBe('task');
  });

  it('does not mistake a page reference for reading', () => {
    expect(parseQuickEntry('Submit assignment on page 4').kind).toBe('task');
  });

  it('handles empty input without throwing', () => {
    expect(parseQuickEntry('   ')).toEqual({ kind: 'task', title: '' });
  });
});
