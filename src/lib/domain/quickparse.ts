/**
 * Natural-language quick entry.
 *
 * Deliberately a small set of regexes rather than a model. It recognises the
 * three things that are genuinely tedious to log through a form — water, pages,
 * focus minutes — and treats everything else as a task title. Being predictable
 * matters more than being clever here: a parser that guesses wrong on "buy 2
 * litres of milk" is worse than no parser at all, so anything ambiguous falls
 * through to a task.
 */

export type QuickIntent =
  | { kind: 'water'; ml: number; label: string }
  | { kind: 'reading'; pages: number; label: string }
  | { kind: 'focus'; minutes: number; label: string }
  | { kind: 'task'; title: string };

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;

/** "drink 500ml", "500 ml", "2l", "drank 1.5 litres" — must mention a volume unit. */
const WATER = new RegExp(String.raw`^(?:drink|drank|water|had)?\s*${NUM}\s*(ml|l|litre|litres|liter|liters)\b`, 'i');

/** "read 20 pages", "20 pages", "20p" — must mention pages. */
const READING = new RegExp(String.raw`^(?:read|reading)?\s*${NUM}\s*(pages?|pgs?|p)\b`, 'i');

/**
 * "study physics for 45 minutes", "45 min focus", "focus 1h".
 * Requires an explicit verb or the word focus so a bare "45 min" stays a task.
 */
const FOCUS_VERB = /(focus|study|studied|work|worked|deep work|session)/i;
const DURATION = new RegExp(String.raw`${NUM}\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b`, 'i');

function toNumber(raw: string): number {
  return Number(raw.replace(',', '.'));
}

export function parseQuickEntry(input: string): QuickIntent {
  const text = input.trim();
  if (!text) return { kind: 'task', title: '' };

  const water = WATER.exec(text);
  if (water) {
    const amount = toNumber(water[1] as string);
    const unit = (water[2] as string).toLowerCase();
    const ml = unit === 'ml' ? amount : amount * 1000;
    if (ml > 0 && ml <= 5000) {
      return { kind: 'water', ml: Math.round(ml), label: `${Math.round(ml)} ml of water` };
    }
  }

  const reading = READING.exec(text);
  if (reading) {
    const pages = Math.round(toNumber(reading[1] as string));
    if (pages > 0 && pages <= 10000) {
      return { kind: 'reading', pages, label: `${pages} ${pages === 1 ? 'page' : 'pages'}` };
    }
  }

  if (FOCUS_VERB.test(text)) {
    const duration = DURATION.exec(text);
    if (duration) {
      const amount = toNumber(duration[1] as string);
      const unit = (duration[2] as string).toLowerCase();
      const minutes = Math.round(unit.startsWith('h') ? amount * 60 : amount);
      if (minutes > 0 && minutes <= 1440) {
        return { kind: 'focus', minutes, label: `${minutes} min of focus` };
      }
    }
  }

  return { kind: 'task', title: text };
}
