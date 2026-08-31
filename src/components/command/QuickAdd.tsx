'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, CornerDownLeft, Droplets, ListTodo, NotebookPen, Repeat2, Timer } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Input } from '@/components/ui/Field';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import { useToast } from '@/components/ui/Toast';
import { parseQuickEntry } from '@/lib/domain/quickparse';
import { todayISO } from '@/lib/domain/dates';
import { cn } from '@/lib/cn';

const WATER_PRESETS = [250, 500, 750, 1000];

/**
 * One box that adds anything.
 *
 * Typing is parsed first — "500ml", "read 20 pages", "study 45 minutes" — and
 * anything unrecognised becomes a task, which is the overwhelmingly common case.
 * The shortcut tiles below cover the same ground for people who would rather tap
 * than type, and the water row is there because adding 500ml has to take about a
 * second on a phone.
 */
export function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const actions = useActions();
  const { data } = useStore();
  const toast = useToast();
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setText('');
      return;
    }
    // Focus after the dialog has actually opened, or the caret lands nowhere.
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [open]);

  const intent = useMemo(() => parseQuickEntry(text), [text]);
  const waterHabit = data.habits.find((h) => h.special_kind === 'water' && !h.is_archived);
  const today = todayISO();

  function commit() {
    if (intent.kind === 'task' && !intent.title) return;

    switch (intent.kind) {
      case 'water':
        actions.addWater(intent.ml);
        toast.success(`Added ${intent.ml} ml`);
        break;
      case 'reading': {
        const current = data.books.find((b) => b.status === 'reading') ?? null;
        actions.logReading({ bookId: current?.id ?? null, pages: intent.pages });
        toast.success(current ? `${intent.pages} pages of ${current.title}` : `Logged ${intent.pages} pages`);
        break;
      }
      case 'focus': {
        const ended = new Date();
        const started = new Date(ended.getTime() - intent.minutes * 60_000);
        actions.saveFocusSession({
          startedAt: started,
          endedAt: ended,
          seconds: intent.minutes * 60,
          category: 'other',
          completed: true,
        });
        toast.success(`Logged ${intent.minutes} min of focus`);
        break;
      }
      case 'task':
        actions.createTask({ title: intent.title, due_date: today });
        toast.success('Task added for today');
        break;
    }
    onClose();
  }

  const go = (href: string) => {
    onClose();
    router.push(href as never);
  };

  const shortcuts = [
    { label: 'Task', icon: ListTodo, onClick: () => go('/tasks?new=1') },
    { label: 'Habit', icon: Repeat2, onClick: () => go('/habits?new=1') },
    { label: 'Journal', icon: NotebookPen, onClick: () => go('/?focus=journal') },
    { label: 'Focus session', icon: Timer, onClick: () => go('/focus') },
    { label: 'Book', icon: BookOpen, onClick: () => go('/reading?new=1') },
    { label: 'Water', icon: Droplets, onClick: () => go('/?focus=water') },
  ];

  return (
    <Sheet open={open} onClose={onClose} title="Quick add">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
      >
        <Input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task, or try “500ml”"
          aria-label="What would you like to add?"
          enterKeyHint="done"
          autoComplete="off"
        />

        <div className="mt-2 min-h-[22px]">
          {text.trim() ? (
            <button
              type="submit"
              className="w-full flex items-center gap-2 text-[13px] text-ink-2 hover:text-ink text-left"
            >
              <CornerDownLeft aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">
                {intent.kind === 'task' ? (
                  <>
                    Add task <span className="text-ink font-medium">{intent.title}</span> for today
                  </>
                ) : (
                  <>
                    Log <span className="text-ink font-medium">{intent.label}</span>
                  </>
                )}
              </span>
            </button>
          ) : (
            <p className="text-[13px] text-ink-3">
              Understands “500ml”, “read 20 pages”, “study 45 minutes”.
            </p>
          )}
        </div>
      </form>

      {waterHabit ? (
        <div className="mt-5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3 mb-2">Water</p>
          <div className="grid grid-cols-4 gap-2">
            {WATER_PRESETS.map((ml) => (
              <button
                key={ml}
                type="button"
                onClick={() => {
                  actions.addWater(ml);
                  toast.success(`Added ${ml >= 1000 ? `${ml / 1000}L` : `${ml}ml`}`);
                  onClose();
                }}
                className="h-11 rounded-[12px] bg-water-soft text-water text-[14px] font-medium press tnum"
              >
                +{ml >= 1000 ? `${ml / 1000}L` : ml}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3 mb-2">Add</p>
        <div className="grid grid-cols-2 gap-2">
          {shortcuts.map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.label}
                type="button"
                onClick={s.onClick}
                className={cn(
                  'flex items-center gap-3 h-12 px-3.5 rounded-[12px]',
                  'bg-surface border border-line text-left press hover:bg-surface-2',
                )}
              >
                <Icon aria-hidden className="size-[18px] text-ink-2 shrink-0" />
                <span className="text-[14px] font-medium truncate">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </Sheet>
  );
}
