'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, MoonStar, Pause } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Field';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import { activeHabits } from '@/lib/domain/habits';
import { addDays, daysBetween, formatLongDate } from '@/lib/domain/dates';
import type { ISODate } from '@/lib/types';

type Step = 'choose' | 'pause' | 'reason' | 'confirm';

const MAX_DAYS = 60;

/**
 * Turning everything off should take a moment's thought.
 *
 * A one-tap "vacation mode" is easy to reach for on a merely bad day, and the
 * habit that gets switched off on a bad day is usually the one that would have
 * helped. So the flow asks the question that actually matters first — is *all*
 * of it impossible, or just some of it? — and offers pausing a few habits as an
 * equal choice rather than a lesser one.
 *
 * The friction is honest, not artificial: nothing here is a fake delay, and the
 * whole thing is still four taps if the answer really is "all of it".
 */
export function VacationSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { data } = useStore();
  const actions = useActions();
  const toast = useToast();

  const today = new Date().toISOString().slice(0, 10) as ISODate;
  const [step, setStep] = useState<Step>('choose');
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState<string>(addDays(today, 7));
  const [keeping, setKeeping] = useState<Set<string>>(new Set());
  const [pausing, setPausing] = useState<Set<string>>(new Set());

  const habits = useMemo(() => activeHabits(data.habits), [data.habits]);

  useEffect(() => {
    if (!open) return;
    setStep('choose');
    setReason('');
    setUntil(addDays(today, 7));
    setKeeping(new Set());
    setPausing(new Set());
  }, [open, today]);

  const days = Math.max(0, daysBetween(today, until) + 1);
  const tooLong = days > MAX_DAYS;

  function toggle(set: Set<string>, id: string, apply: (next: Set<string>) => void) {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    apply(next);
  }

  function commitPause() {
    for (const habit of habits) {
      if (pausing.has(habit.id)) actions.updateHabit(habit, { is_paused: true });
    }
    toast.success(
      `${pausing.size} habit${pausing.size === 1 ? '' : 's'} paused. Everything else carries on.`,
    );
    onClose();
  }

  /**
   * Two different mechanisms, chosen by whether anything is being kept.
   *
   * `vacation_until` is a single global window — it makes every habit a rest day,
   * which is exactly right when the answer is "all of it" and needs no
   * per-habit bookkeeping. But it cannot express exceptions, so when the user
   * says they can still keep something, the honest implementation is to pause
   * the rest individually and leave the kept ones genuinely live.
   *
   * Using the wrong one here would make the summary on the previous screen a
   * lie, which matters more than the extra branch.
   */
  function commitVacation() {
    if (keeping.size === 0) {
      actions.updateProfile({ vacation_until: until });
      toast.success(`Vacation until ${formatLongDate(until)}. Enjoy it properly.`);
    } else {
      for (const habit of habits) {
        if (!keeping.has(habit.id)) actions.updateHabit(habit, { is_paused: true });
      }
      toast.success(
        `${keeping.size} habit${keeping.size === 1 ? '' : 's'} still running. The rest are paused.`,
      );
    }

    if (reason.trim()) {
      actions.saveJournal(today, { improve: reason.trim() });
    }
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="lg"
      title={
        step === 'choose'
          ? 'Taking a break?'
          : step === 'pause'
            ? 'Which ones are pausing?'
            : step === 'reason'
              ? 'What is going on?'
              : 'Before you switch it off'
      }
      description={
        step === 'choose'
          ? 'There is more than one way to do this. The first one is usually enough.'
          : undefined
      }
    >
      {/* ---------- Step 1: is it really everything? ---------- */}
      {step === 'choose' ? (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setStep('pause')}
            className="w-full text-left p-4 rounded-card border border-line bg-surface hover:bg-surface-2 press"
          >
            <span className="flex items-start gap-3">
              <Pause aria-hidden className="size-[18px] text-ink-2 shrink-0 mt-0.5" />
              <span className="min-w-0">
                <span className="block text-[15.5px] font-medium">Pause a few habits</span>
                <span className="block text-[13px] text-ink-2 mt-1 leading-relaxed">
                  Gym is off while you travel, but you can still drink water and read. The rest of
                  your day keeps counting, and so do those streaks.
                </span>
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStep('reason')}
            className="w-full text-left p-4 rounded-card border border-line bg-surface hover:bg-surface-2 press"
          >
            <span className="flex items-start gap-3">
              <MoonStar aria-hidden className="size-[18px] text-ink-2 shrink-0 mt-0.5" />
              <span className="min-w-0">
                <span className="block text-[15.5px] font-medium">Switch everything off</span>
                <span className="block text-[13px] text-ink-2 mt-1 leading-relaxed">
                  Every habit becomes a rest day. Nothing is marked missed and no streak breaks —
                  but nothing moves forward either.
                </span>
              </span>
            </span>
          </button>

          <p className="text-[12.5px] text-ink-3 pt-2 leading-relaxed">
            For a single off day you do not need either of these — open any habit and tap
            <span className="text-ink-2"> Rest day</span>.
          </p>
        </div>
      ) : null}

      {/* ---------- Step 2a: pause a subset ---------- */}
      {step === 'pause' ? (
        <div>
          <p className="text-[14px] text-ink-2 leading-relaxed">
            Pick the ones that genuinely cannot happen. Everything you leave unticked keeps running.
          </p>

          <div className="mt-4 border border-line rounded-ctl overflow-hidden">
            {habits.map((habit) => {
              const on = pausing.has(habit.id);
              return (
                <button
                  key={habit.id}
                  type="button"
                  onClick={() => toggle(pausing, habit.id, setPausing)}
                  aria-pressed={on}
                  className="w-full flex items-center gap-3 px-3.5 py-3 border-b border-line last:border-b-0 text-left hover:bg-surface-2"
                >
                  <HabitIcon name={habit.icon} color={habit.color} size={17} />
                  <span className={cn('grow min-w-0 text-[15px] truncate', on && 'text-ink-3')}>
                    {habit.name}
                  </span>
                  <span
                    className={cn(
                      'size-[22px] rounded-[7px] border-2 grid place-items-center shrink-0',
                      on ? 'bg-accent border-accent text-accent-fg' : 'border-line-strong text-transparent',
                    )}
                  >
                    <Check aria-hidden className="size-3" strokeWidth={3.4} />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex gap-2 mt-5">
            <Button variant="ghost" size="md" onClick={() => setStep('choose')}>
              <ArrowLeft aria-hidden className="size-4" />
              Back
            </Button>
            <div className="grow" />
            <Button variant="primary" size="md" disabled={pausing.size === 0} onClick={commitPause}>
              Pause {pausing.size > 0 ? pausing.size : ''}
            </Button>
          </div>
          <p className="text-[12.5px] text-ink-3 mt-3">
            Paused habits keep their history and un-pause from the Habits screen whenever you are back.
          </p>
        </div>
      ) : null}

      {/* ---------- Step 2b: the reflective bit ---------- */}
      {step === 'reason' ? (
        <div className="space-y-5">
          <div>
            <label htmlFor="vac-reason" className="block text-[14px] font-medium mb-2">
              Why are you switching everything off?
            </label>
            <Textarea
              id="vac-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Travelling with no gym or kitchen. Back on the 14th."
            />
            <p className="text-[12.5px] text-ink-3 mt-2 leading-relaxed">
              This is for you, not for us — it is saved to today&rsquo;s journal so the gap in your
              calendar has an explanation when you look back.
            </p>
          </div>

          <div>
            <p className="text-[14px] font-medium mb-2">Is there anything you could still keep?</p>
            <p className="text-[13px] text-ink-2 mb-3 leading-relaxed">
              Tick anything that is still possible. Those stay live and keep counting, even while
              everything else is off.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {habits.map((habit) => {
                const on = keeping.has(habit.id);
                return (
                  <button
                    key={habit.id}
                    type="button"
                    onClick={() => toggle(keeping, habit.id, setKeeping)}
                    aria-pressed={on}
                    className={cn(
                      'inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-[13px] press border transition-colors',
                      on
                        ? 'bg-success-soft border-success/40 text-success'
                        : 'bg-surface-2 border-transparent text-ink-2',
                    )}
                  >
                    <HabitIcon name={habit.icon} color={on ? 'emerald' : habit.color} size={14} />
                    <span className="truncate max-w-[11rem]">{habit.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-2">
            <Button variant="ghost" size="md" onClick={() => setStep('choose')}>
              <ArrowLeft aria-hidden className="size-4" />
              Back
            </Button>
            <div className="grow" />
            <Button
              variant="primary"
              size="md"
              disabled={reason.trim().length < 10}
              onClick={() => setStep('confirm')}
            >
              Continue
            </Button>
          </div>
          {reason.trim().length > 0 && reason.trim().length < 10 ? (
            <p className="text-[12.5px] text-ink-3">A few more words.</p>
          ) : null}
        </div>
      ) : null}

      {/* ---------- Step 3: dates and consequences ---------- */}
      {step === 'confirm' ? (
        <div className="space-y-5">
          <div>
            <label htmlFor="vac-until" className="block text-[14px] font-medium mb-2">
              Back on
            </label>
            <Input
              id="vac-until"
              type="date"
              value={until}
              min={today}
              onChange={(e) => setUntil(e.target.value)}
              className="tnum"
            />
            <div className="flex gap-1.5 mt-2">
              {[3, 7, 14, 30].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setUntil(addDays(today, n))}
                  className={cn(
                    'h-9 px-3 rounded-[10px] text-[13px] font-medium press tnum',
                    until === addDays(today, n)
                      ? 'bg-accent text-accent-fg'
                      : 'bg-surface-2 text-ink-2',
                  )}
                >
                  {n}d
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-ctl bg-surface-2 px-4 py-3.5">
            <p className="text-[13px] font-medium mb-2">Here is what happens</p>
            <ul className="text-[13px] text-ink-2 space-y-1.5 leading-relaxed">
              <li>
                <span className="text-ink tnum">{days}</span> day{days === 1 ? '' : 's'} count as rest
                days. No streak breaks.
              </li>
              <li>Those days show as neutral on your calendar, not as failures.</li>
              {keeping.size > 0 ? (
                <>
                  <li className="text-success">
                    {keeping.size} habit{keeping.size === 1 ? '' : 's'} stay live and keep counting.
                  </li>
                  <li>
                    The other {habits.length - keeping.size} are paused, and come back from the
                    Habits screen or with one tap in Settings.
                  </li>
                </>
              ) : (
                <>
                  <li>Nothing moves forward. Your grove stops growing.</li>
                  <li>You can end it early from Settings at any time.</li>
                </>
              )}
            </ul>
          </div>

          {tooLong ? (
            <p className="text-[13px] text-danger">
              That is longer than {MAX_DAYS} days. Pick a nearer date — you can always extend it.
            </p>
          ) : null}

          <div className="flex gap-2">
            <Button variant="ghost" size="md" onClick={() => setStep('reason')}>
              <ArrowLeft aria-hidden className="size-4" />
              Back
            </Button>
            <div className="grow" />
            <Button variant="primary" size="md" disabled={days < 1 || tooLong} onClick={commitVacation}>
              Start vacation
            </Button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
