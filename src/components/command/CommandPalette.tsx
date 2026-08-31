'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CornerDownLeft, Search } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Input } from '@/components/ui/Field';
import { useStore } from '@/lib/store/DataProvider';
import { NAV } from '@/lib/nav';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { formatShortDate } from '@/lib/domain/dates';
import { cn } from '@/lib/cn';

interface Result {
  id: string;
  title: string;
  subtitle: string;
  group: string;
  href: string;
  icon?: { name: string; color: string };
}

const MAX_PER_GROUP = 5;

/**
 * Global search.
 *
 * Runs entirely against the in-memory dataset, so it is instant and works
 * offline. Ranking is a simple prefix-beats-substring rule rather than fuzzy
 * matching: for a personal corpus of a few hundred items, exactness is more
 * useful than tolerance, and it never surprises you with a wild match.
 */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { data } = useStore();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActive(0);
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [open]);

  const results = useMemo<Result[]>(() => {
    const q = query.trim().toLowerCase();

    if (!q) {
      return NAV.map((item) => ({
        id: `nav:${item.href}`,
        title: item.label,
        subtitle: 'Go to',
        group: 'Navigate',
        href: item.href,
      }));
    }

    const score = (text: string): number => {
      const t = text.toLowerCase();
      if (t === q) return 3;
      if (t.startsWith(q)) return 2;
      if (t.includes(q)) return 1;
      return 0;
    };

    const collected: (Result & { rank: number })[] = [];
    const push = (r: Result, rank: number) => {
      if (rank > 0) collected.push({ ...r, rank });
    };

    for (const item of NAV) {
      push({ id: `nav:${item.href}`, title: item.label, subtitle: 'Go to', group: 'Navigate', href: item.href }, score(item.label));
    }

    for (const task of data.tasks) {
      const rank = Math.max(score(task.title), score(task.notes ?? '') * 0.5);
      push(
        {
          id: `task:${task.id}`,
          title: task.title,
          subtitle: task.completed_at
            ? 'Completed'
            : task.due_date
              ? `Due ${formatShortDate(task.due_date)}`
              : 'Inbox',
          group: 'Tasks',
          href: '/tasks',
        },
        rank,
      );
    }

    for (const habit of data.habits) {
      if (habit.is_archived) continue;
      push(
        {
          id: `habit:${habit.id}`,
          title: habit.name,
          subtitle: 'Habit',
          group: 'Habits',
          href: '/habits',
          icon: { name: habit.icon, color: habit.color },
        },
        score(habit.name),
      );
    }

    for (const goal of data.goals) {
      push(
        { id: `goal:${goal.id}`, title: goal.name, subtitle: 'Goal', group: 'Goals', href: '/goals' },
        Math.max(score(goal.name), score(goal.description ?? '') * 0.5),
      );
    }

    for (const book of data.books) {
      push(
        {
          id: `book:${book.id}`,
          title: book.title,
          subtitle: book.author ?? 'Book',
          group: 'Books',
          href: '/reading',
        },
        Math.max(score(book.title), score(book.author ?? '')),
      );
    }

    for (const entry of data.journalEntries) {
      const haystack = [entry.went_well, entry.improve, entry.feeling].filter(Boolean).join(' ');
      const rank = score(haystack);
      if (rank > 0) {
        push(
          {
            id: `journal:${entry.id}`,
            title: formatShortDate(entry.date),
            subtitle: haystack.slice(0, 80),
            group: 'Journal',
            href: `/calendar?date=${entry.date}`,
          },
          rank,
        );
      }
    }

    for (const g of data.gratitudeEntries) {
      const rank = score(g.text);
      if (rank > 0 && g.text.trim()) {
        push(
          {
            id: `grat:${g.id}`,
            title: g.text.slice(0, 60),
            subtitle: `Gratitude · ${formatShortDate(g.date)}`,
            group: 'Journal',
            href: `/calendar?date=${g.date}`,
          },
          rank,
        );
      }
    }

    collected.sort((a, b) => b.rank - a.rank || a.title.localeCompare(b.title));

    const perGroup = new Map<string, number>();
    const out: Result[] = [];
    for (const item of collected) {
      const n = perGroup.get(item.group) ?? 0;
      if (n >= MAX_PER_GROUP) continue;
      perGroup.set(item.group, n + 1);
      out.push(item);
      if (out.length >= 24) break;
    }
    return out;
  }, [data, query]);

  useEffect(() => setActive(0), [query]);

  const grouped = useMemo(() => {
    const map = new Map<string, Result[]>();
    for (const r of results) {
      const list = map.get(r.group);
      if (list) list.push(r);
      else map.set(r.group, [r]);
    }
    return [...map.entries()];
  }, [results]);

  function choose(result: Result | undefined) {
    if (!result) return;
    onClose();
    router.push(result.href as never);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[active]);
    }
  }

  // Keep the highlighted row in view when navigating by keyboard.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  let index = -1;

  return (
    <Sheet open={open} onClose={onClose} title="Search" size="lg">
      <div className="relative">
        <Search aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 size-[18px] text-ink-3" />
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search tasks, habits, goals, books, journal…"
          aria-label="Search"
          className="pl-10"
          autoComplete="off"
          role="combobox"
          aria-expanded
          aria-controls="palette-results"
        />
      </div>

      <div id="palette-results" ref={listRef} role="listbox" className="mt-3 max-h-[52dvh] overflow-y-auto -mx-1 px-1">
        {results.length === 0 ? (
          <div className="py-10 text-center">
            <div className="mx-auto size-10 rounded-full bg-surface-2 grid place-items-center text-ink-3">
              <Search aria-hidden className="size-[18px]" />
            </div>
            <p className="text-[14.5px] mt-3">Nothing matches “{query.trim()}”</p>
            <p className="text-[13px] text-ink-3 mt-1">
              Search covers tasks, habits, goals, books and everything you have journalled.
            </p>
          </div>
        ) : (
          grouped.map(([group, items]) => (
            <div key={group} className="mb-3 last:mb-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3 px-2 py-1.5">
                {group}
              </p>
              {items.map((item) => {
                index += 1;
                const isActive = index === active;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    data-active={isActive}
                    onMouseEnter={() => setActive(results.indexOf(item))}
                    onClick={() => choose(item)}
                    className={cn(
                      'w-full flex items-center gap-3 px-2.5 h-11 rounded-[10px] text-left',
                      isActive ? 'bg-surface-2' : 'hover:bg-surface-2',
                    )}
                  >
                    {item.icon ? (
                      <HabitIcon name={item.icon.name} color={item.icon.color} size={17} />
                    ) : (
                      <Search aria-hidden className="size-4 text-ink-3 shrink-0" />
                    )}
                    <span className="min-w-0 grow">
                      <span className="block text-[14px] truncate">{item.title}</span>
                      <span className="block text-[12px] text-ink-3 truncate">{item.subtitle}</span>
                    </span>
                    {isActive ? <CornerDownLeft aria-hidden className="size-3.5 text-ink-3 shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      <div className="hidden sm:flex items-center gap-4 mt-3 pt-3 border-t border-line text-[11.5px] text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          to move
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↵</Kbd>
          to open
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Kbd>esc</Kbd>
          to close
        </span>
      </div>
    </Sheet>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="font-sans text-[11px] leading-none border border-line rounded-[5px] px-1.5 py-1 bg-surface-2 text-ink-2">
      {children}
    </kbd>
  );
}
