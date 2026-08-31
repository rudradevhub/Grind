'use client';

import { useMemo, useState } from 'react';
import { Check, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Input } from '@/components/ui/Field';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import { LIBRARY, isAlreadyAdded, searchLibrary } from '@/lib/domain/habitLibrary';
import type { HabitTemplate } from '@/lib/domain/defaultHabits';

/**
 * Pick-a-habit, rather than build-a-habit.
 *
 * Everything here is pre-configured and adds in one tap. The custom builder is
 * still reachable, but it is deliberately the second option rather than the
 * first — the blank form is what makes starting feel like work.
 */
export function HabitLibrary({
  open,
  onClose,
  onCustom,
}: {
  open: boolean;
  onClose: () => void;
  onCustom: () => void;
}) {
  const { data } = useStore();
  const actions = useActions();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>(LIBRARY[0]?.key ?? 'body');

  // Matched on name so a habit added from onboarding is still recognised here.
  const existingNames = useMemo(
    () =>
      new Set(
        data.habits.filter((habit) => !habit.is_archived).map((habit) => habit.name.trim().toLowerCase()),
      ),
    [data.habits],
  );

  const results = query.trim() ? searchLibrary(query) : null;
  const active = LIBRARY.find((c) => c.key === category) ?? LIBRARY[0];

  function add(template: HabitTemplate) {
    if (isAlreadyAdded(template, existingNames)) return;
    actions.createHabit({
      name: template.name,
      icon: template.icon,
      color: template.color,
      kind: template.kind,
      direction: template.direction,
      target_value: template.target_value,
      unit: template.unit,
      step: template.step,
      schedule: template.schedule,
      days_of_week: template.days_of_week,
      weekly_target: template.weekly_target,
      special_kind: template.special_kind,
    });
    toast.success(`${template.name} added`);
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add a habit"
      description="Pick one to start. You can change anything about it later."
      size="lg"
      footer={
        <button
          type="button"
          onClick={() => {
            onClose();
            onCustom();
          }}
          className="w-full h-11 rounded-[12px] border border-line bg-surface text-ink font-medium press inline-flex items-center justify-center gap-2"
        >
          <SlidersHorizontal aria-hidden className="size-4" />
          Build a custom one instead
        </button>
      }
    >
      <div className="relative">
        <Search aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 size-[18px] text-ink-3" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search habits…"
          aria-label="Search the habit library"
          className="pl-10"
          autoComplete="off"
        />
      </div>

      {/* Category rail. Hidden while searching, since results cut across it. */}
      {!results ? (
        <div className="flex gap-1.5 mt-3 -mx-1 px-1 overflow-x-auto no-scrollbar">
          {LIBRARY.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategory(c.key)}
              aria-pressed={c.key === category}
              className={cn(
                'shrink-0 h-9 px-3.5 rounded-[10px] text-[13.5px] font-medium press transition-colors',
                c.key === category ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-ink-2 hover:text-ink',
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
      ) : null}

      {!results && active ? (
        <p className="text-[13px] text-ink-3 mt-3">{active.blurb}</p>
      ) : null}

      <div className="mt-3 space-y-1.5">
        {(results ?? active?.habits ?? []).map((template) => {
          const added = isAlreadyAdded(template, existingNames);
          return (
            <button
              key={template.key}
              type="button"
              disabled={added}
              onClick={() => add(template)}
              className={cn(
                'w-full flex items-center gap-3 p-3 rounded-[12px] border text-left transition-colors',
                added
                  ? 'border-line bg-surface-2/60 cursor-default'
                  : 'border-line bg-surface hover:bg-surface-2 press',
              )}
            >
              <span className="shrink-0 size-9 rounded-[10px] bg-surface-2 grid place-items-center">
                <HabitIcon name={template.icon} color={template.color} size={17} />
              </span>
              <span className="min-w-0 grow">
                <span className={cn('block text-[15px] truncate', added && 'text-ink-3')}>
                  {template.name}
                </span>
                <span className="block text-[12.5px] text-ink-3 truncate">
                  {template.hint || describeTemplate(template)}
                </span>
              </span>
              <span
                className={cn(
                  'shrink-0 size-8 rounded-full grid place-items-center',
                  added ? 'text-success' : 'bg-surface-2 text-ink-2',
                )}
              >
                {added ? (
                  <Check aria-hidden className="size-4" strokeWidth={2.6} />
                ) : (
                  <Plus aria-hidden className="size-4" strokeWidth={2.6} />
                )}
              </span>
            </button>
          );
        })}

        {results && results.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-[14px] text-ink-2">Nothing in the library matches “{query.trim()}”.</p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onCustom();
              }}
              className="mt-3 h-10 px-4 rounded-[12px] bg-accent text-accent-fg text-[14px] font-medium press"
            >
              Create “{query.trim()}”
            </button>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

/** A one-line summary of how a template behaves, for rows without a hint. */
function describeTemplate(t: HabitTemplate): string {
  const parts: string[] = [];

  if (t.kind === 'quantity' && t.target_value !== null) {
    const unit = t.unit === 'min' ? 'min' : t.unit === 'ml' ? 'ml' : t.unit === 'pages' ? 'pages' : '';
    parts.push(
      `${t.direction === 'at_most' ? 'Under' : 'At least'} ${t.target_value}${unit ? ` ${unit}` : ''}`,
    );
  } else if (t.kind === 'avoid') {
    parts.push('Stay away from it');
  } else {
    parts.push('Done or not done');
  }

  if (t.schedule === 'weekly') parts.push(`${t.weekly_target}× a week`);
  else if (t.schedule === 'days_of_week') parts.push('Weekdays');

  return parts.join(' · ');
}
