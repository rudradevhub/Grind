'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import type { ISODate } from '@/lib/types';

/**
 * The three gratitude lines.
 *
 * Shared between the journal card and the gratitude habit's own sheet, so the
 * habit can be satisfied from wherever the user happens to be. There is exactly
 * one source of truth — the gratitude_entries rows — which is what makes the
 * habit impossible to tick without actually writing something.
 */
export function GratitudeFields({
  date,
  readOnly = false,
  autoFocusFirst = false,
}: {
  date: ISODate;
  readOnly?: boolean;
  autoFocusFirst?: boolean;
}) {
  const { data } = useStore();
  const actions = useActions();

  const values = [1, 2, 3].map(
    (position) =>
      data.gratitudeEntries.find((g) => g.date === date && g.position === position)?.text ?? '',
  );

  return (
    <div className="space-y-2">
      {values.map((text, i) => (
        <GratitudeLine
          key={i}
          index={i + 1}
          value={text}
          readOnly={readOnly}
          autoFocus={autoFocusFirst && i === 0}
          onSave={(next) => actions.setGratitude(date, i + 1, next)}
        />
      ))}
    </div>
  );
}

const PLACEHOLDERS = [
  'Something small counts',
  'A person, a moment, a meal',
  'Anything at all',
];

function GratitudeLine({
  index,
  value,
  onSave,
  readOnly,
  autoFocus,
}: {
  index: number;
  value: string;
  onSave: (next: string) => void;
  readOnly: boolean;
  autoFocus?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const dirty = useRef(false);

  // Accept updates arriving from another device, but never clobber what is
  // being typed on this one.
  useEffect(() => {
    if (!dirty.current) setDraft(value);
  }, [value]);

  const filled = draft.trim().length > 0;

  function commit() {
    dirty.current = false;
    if (draft.trim() !== value.trim()) onSave(draft.trim());
  }

  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden
        className={cn(
          'shrink-0 size-6 rounded-full grid place-items-center text-[12px] font-medium tnum',
          'transition-colors duration-[160ms]',
          filled ? 'bg-success text-white' : 'bg-surface-2 text-ink-3',
        )}
      >
        {index}
      </span>
      <input
        value={draft}
        readOnly={readOnly}
        autoFocus={autoFocus}
        onChange={(e) => {
          dirty.current = true;
          setDraft(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          commit();
          // Move to the next line rather than dismissing the keyboard, so all
          // three can be written in one uninterrupted pass on a phone.
          const inputs = Array.from(
            (e.currentTarget.closest('[data-gratitude], form, div')?.parentElement ?? document).querySelectorAll('input'),
          );
          const next = inputs[inputs.indexOf(e.currentTarget) + 1];
          if (next instanceof HTMLInputElement) next.focus();
          else e.currentTarget.blur();
        }}
        placeholder={PLACEHOLDERS[index - 1]}
        aria-label={`Gratitude ${index} of 3`}
        enterKeyHint={index < 3 ? 'next' : 'done'}
        className={cn(
          'grow min-w-0 h-11 px-3 rounded-[10px] bg-surface-2 border border-transparent',
          'text-[15px] placeholder:text-ink-3',
          'focus:outline-none focus:border-line-strong focus:bg-surface transition-colors',
        )}
      />
    </div>
  );
}
