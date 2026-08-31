'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Textarea } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import type { ISODate } from '@/lib/types';

const MOODS = ['Rough', 'Low', 'Okay', 'Good', 'Great'] as const;

/**
 * The daily journal.
 *
 * Three gratitude lines are visible by default and the reflection is collapsed,
 * because journalling is optional and a wall of empty textareas reads as
 * homework. Everything saves on blur with a debounce — there is no Save button,
 * so nothing can be lost by navigating away mid-thought.
 */
export function JournalCard({ date, readOnly = false }: { date: ISODate; readOnly?: boolean }) {
  const { data } = useStore();
  const actions = useActions();
  const [expanded, setExpanded] = useState(false);

  const entry = useMemo(() => data.journalEntries.find((j) => j.date === date), [data.journalEntries, date]);
  const gratitude = useMemo(() => {
    const found = new Map(data.gratitudeEntries.filter((g) => g.date === date).map((g) => [g.position, g.text]));
    return [1, 2, 3].map((p) => found.get(p) ?? '');
  }, [data.gratitudeEntries, date]);

  const hasReflection =
    Boolean(entry?.went_well?.trim() || entry?.improve?.trim() || entry?.feeling?.trim()) ||
    entry?.mood != null;

  useEffect(() => {
    if (hasReflection) setExpanded(true);
  }, [hasReflection]);

  return (
    <Card className="p-4 sm:p-5">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">Gratitude</h2>
      <p className="text-[13px] text-ink-2 mt-1">Three things you are grateful for today.</p>

      <div className="mt-3 space-y-2">
        {gratitude.map((text, i) => (
          <GratitudeLine
            key={i}
            index={i + 1}
            value={text}
            readOnly={readOnly}
            onSave={(next) => actions.setGratitude(date, i + 1, next)}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="mt-4 w-full flex items-center justify-between gap-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3 hover:text-ink-2"
      >
        <span>Reflection</span>
        <ChevronDown
          aria-hidden
          className={cn('size-4 transition-transform duration-[160ms]', expanded && 'rotate-180')}
        />
      </button>

      {expanded ? (
        <div className="mt-3 space-y-3 animate-fade-in">
          <AutoSaveArea
            label="What went well?"
            value={entry?.went_well ?? ''}
            readOnly={readOnly}
            onSave={(v) => actions.saveJournal(date, { went_well: v || null })}
          />
          <AutoSaveArea
            label="What could be better tomorrow?"
            value={entry?.improve ?? ''}
            readOnly={readOnly}
            onSave={(v) => actions.saveJournal(date, { improve: v || null })}
          />

          <div>
            <p className="text-[13px] font-medium text-ink-2 mb-2">How did today feel?</p>
            <div className="flex gap-1.5" role="radiogroup" aria-label="Mood">
              {MOODS.map((label, i) => {
                const value = i + 1;
                const active = entry?.mood === value;
                return (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={readOnly}
                    onClick={() => actions.saveJournal(date, { mood: active ? null : value })}
                    className={cn(
                      'flex-1 h-10 rounded-[10px] text-[12.5px] font-medium press transition-colors',
                      active ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-ink-2 hover:text-ink',
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function GratitudeLine({
  index,
  value,
  onSave,
  readOnly,
}: {
  index: number;
  value: string;
  onSave: (next: string) => void;
  readOnly: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const dirty = useRef(false);

  // Accept updates arriving from another device, but never clobber what is being
  // typed on this one.
  useEffect(() => {
    if (!dirty.current) setDraft(value);
  }, [value]);

  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden
        className="shrink-0 size-6 rounded-full bg-surface-2 grid place-items-center text-[12px] font-medium text-ink-3 tnum"
      >
        {index}
      </span>
      <input
        value={draft}
        readOnly={readOnly}
        onChange={(e) => {
          dirty.current = true;
          setDraft(e.target.value);
        }}
        onBlur={() => {
          dirty.current = false;
          if (draft !== value) onSave(draft.trim());
        }}
        placeholder={index === 1 ? 'Something small counts' : ''}
        aria-label={`Gratitude ${index}`}
        className={cn(
          'grow min-w-0 h-10 px-3 rounded-[10px] bg-surface-2 border border-transparent',
          'text-[15px] placeholder:text-ink-3',
          'focus:outline-none focus:border-line-strong focus:bg-surface transition-colors',
        )}
      />
    </div>
  );
}

function AutoSaveArea({
  label,
  value,
  onSave,
  readOnly,
}: {
  label: string;
  value: string;
  onSave: (next: string) => void;
  readOnly: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) setDraft(value);
  }, [value]);

  return (
    <label className="block">
      <span className="block text-[13px] font-medium text-ink-2 mb-1.5">{label}</span>
      <Textarea
        value={draft}
        readOnly={readOnly}
        rows={2}
        onChange={(e) => {
          dirty.current = true;
          setDraft(e.target.value);
        }}
        onBlur={() => {
          dirty.current = false;
          if (draft !== value) onSave(draft.trim());
        }}
      />
    </label>
  );
}
