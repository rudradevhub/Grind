import { describe, expect, it } from 'vitest';
import { toISODate } from '@/lib/domain/dates';
import { KEEP, copyKey, surplus, takenOn } from '@/lib/store/history';

describe('earlier copies', () => {
  it('drops only the oldest beyond the limit', () => {
    const keys = Array.from({ length: KEEP + 2 }, (_, i) => copyKey(1000 + i));
    expect(surplus([...keys].reverse()).sort()).toEqual([copyKey(1000), copyKey(1001)]);
    expect(surplus(keys.slice(0, KEEP))).toEqual([]);
  });

  it('knows whether a day already has one', () => {
    const at = new Date(2026, 7, 31, 9).getTime();
    expect(takenOn([copyKey(at)], toISODate(new Date(at)))).toBe(true);
    expect(takenOn([copyKey(at)], '2026-09-01')).toBe(false);
  });
});
