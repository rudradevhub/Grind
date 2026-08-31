'use client';

import { useMemo, useState } from 'react';
import { Droplets, Plus, Undo2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Sheet } from '@/components/ui/Sheet';
import { Input } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/Bits';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import { useToast } from '@/components/ui/Toast';
import { lastNDays } from '@/lib/domain/dates';
import type { Habit, ISODate } from '@/lib/types';

const PRESETS = [250, 500, 750, 1000];

function formatMl(ml: number): string {
  if (ml >= 1000) {
    const litres = ml / 1000;
    return `${litres % 1 === 0 ? litres : litres.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}L`;
  }
  return `${Math.round(ml)}ml`;
}

/**
 * The water tracker.
 *
 * Optimised around one number: adding 500ml must take about a second on a phone.
 * That is why the four presets are full-width buttons at the top of the card
 * rather than behind a menu, and why every tap is optimistic — the bar moves
 * before the network is involved at all.
 */
export function WaterCard({
  habit,
  date,
  total,
  today,
}: {
  habit: Habit;
  date: ISODate;
  total: number;
  today: ISODate;
}) {
  const actions = useActions();
  const { data } = useStore();
  const toast = useToast();
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  const goal = habit.target_value ?? 4000;
  const progress = goal > 0 ? Math.min(1, total / goal) : 0;
  const remaining = Math.max(0, goal - total);
  const readOnly = date > today;

  const entries = useMemo(
    () =>
      data.waterEntries
        .filter((e) => e.date === date)
        .sort((a, b) => b.logged_at.localeCompare(a.logged_at)),
    [data.waterEntries, date],
  );

  const weeklyAverage = useMemo(() => {
    const days = lastNDays(today, 7);
    const totals = days.map((d) =>
      data.waterEntries.filter((e) => e.date === d).reduce((s, e) => s + e.amount_ml, 0),
    );
    return totals.reduce((a, b) => a + b, 0) / days.length;
  }, [data.waterEntries, today]);

  function add(ml: number) {
    const id = actions.addWater(ml, date);
    if (!id) return;
    toast.show(`+${formatMl(ml)}`, {
      action: { label: 'Undo', onClick: () => actions.removeWater(id) },
    });
  }

  return (
    <>
      <Card className="overflow-hidden">
        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-water">
                <Droplets aria-hidden className="size-[18px]" />
                <span className="text-[13px] font-semibold uppercase tracking-[0.06em]">Water</span>
              </div>
              <p className="mt-2 tnum">
                <span className="text-[30px] font-semibold tracking-tight leading-none">
                  {formatMl(total)}
                </span>
                <span className="text-[15px] text-ink-3"> / {formatMl(goal)}</span>
              </p>
              <p className="text-[13px] text-ink-2 mt-1.5 tnum">
                {remaining > 0
                  ? `${formatMl(remaining)} to go · ${Math.round(progress * 100)}%`
                  : 'Goal reached. Nice.'}
              </p>
            </div>

            <WaterGauge progress={progress} />
          </div>

          {/* The fast path. Full-width, thumb-sized, no menu in the way. */}
          {!readOnly ? (
            <div className="grid grid-cols-5 gap-2 mt-4">
              {PRESETS.map((ml) => (
                <button
                  key={ml}
                  type="button"
                  onClick={() => add(ml)}
                  className="h-12 rounded-[12px] bg-water-soft text-water text-[14px] font-semibold press tnum"
                >
                  +{ml >= 1000 ? `${ml / 1000}L` : ml}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setCustom('');
                  setCustomOpen(true);
                }}
                aria-label="Add a custom amount"
                className="h-12 rounded-[12px] bg-surface-2 text-ink-2 grid place-items-center press"
              >
                <Plus aria-hidden className="size-5" strokeWidth={2.4} />
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t border-line bg-surface-2/40">
          <p className="text-[12.5px] text-ink-3 tnum truncate">
            7-day average {formatMl(Math.round(weeklyAverage))}
          </p>
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="text-[13px] font-medium text-ink-2 hover:text-ink shrink-0"
          >
            {entries.length > 0 ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : 'History'}
          </button>
        </div>
      </Card>

      <Sheet
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        title="Custom amount"
        description="In millilitres."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = Number(custom.replace(',', '.'));
            if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 5000) return;
            add(Math.round(parsed));
            setCustomOpen(false);
          }}
        >
          <Input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            inputMode="numeric"
            type="text"
            placeholder="e.g. 330"
            aria-label="Amount in millilitres"
            className="text-center text-[17px] font-semibold tnum h-12"
            autoFocus
          />
          <Button type="submit" variant="primary" size="lg" block className="mt-3">
            Add
          </Button>
        </form>
      </Sheet>

      <Sheet
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Today's water"
        description={`${formatMl(total)} across ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}.`}
      >
        {entries.length === 0 ? (
          <EmptyState
            icon={<Droplets aria-hidden className="size-5" />}
            title="Nothing logged yet"
            message="Every glass you add shows up here with the time you drank it."
          />
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 py-3">
                <span className="text-[13px] text-ink-3 tnum w-14 shrink-0">
                  {new Date(entry.logged_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                <span className="text-[15px] font-medium tnum grow">{formatMl(entry.amount_ml)}</span>
                <button
                  type="button"
                  onClick={() => actions.removeWater(entry.id)}
                  aria-label={`Remove ${formatMl(entry.amount_ml)} logged at ${new Date(entry.logged_at).toLocaleTimeString()}`}
                  className="size-9 rounded-full grid place-items-center text-ink-3 hover:text-danger press shrink-0"
                >
                  <Undo2 aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </>
  );
}

/**
 * A filling glass rather than a ring — water is the one metric where a literal
 * metaphor beats an abstract one, and it reads at a glance from across a room.
 */
function WaterGauge({ progress }: { progress: number }) {
  const height = Math.max(0, Math.min(1, progress)) * 100;
  return (
    <div
      className="relative w-[52px] h-[64px] shrink-0 rounded-[10px] border-2 border-water/25 overflow-hidden bg-water-soft"
      role="progressbar"
      aria-valuenow={Math.round(progress * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Water goal progress"
    >
      <div
        className="absolute inset-x-0 bottom-0 bg-water/85"
        style={{ height: `${height}%`, transition: 'height var(--dur-slow) var(--ease)' }}
      />
      <div
        aria-hidden
        className={cn(
          'absolute inset-0 grid place-items-center text-[13px] font-semibold tnum',
          progress > 0.55 ? 'text-white' : 'text-water',
        )}
      >
        {Math.round(progress * 100)}%
      </div>
    </div>
  );
}
