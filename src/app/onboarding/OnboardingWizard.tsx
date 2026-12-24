'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Pencil } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/lib/cn';
import { useStore } from '@/lib/store/DataProvider';
import { useRestore } from '@/components/system/useRestore';
import { useActions } from '@/lib/store/actions';
import { DEFAULT_GOALS, DEFAULT_HABITS, type HabitTemplate } from '@/lib/domain/defaultHabits';
import { formatHabitValue } from '@/lib/domain/habits';
import { newId } from '@/lib/store/schema';

type Step = 0 | 1 | 2;

/**
 * Three screens, then the dashboard.
 *
 * The habit list is preselected with sensible defaults and every row is
 * editable in place, so the fastest path through is two taps — but a user who
 * wants to rename everything before committing can, and nothing is written to
 * the database until the final step. That matters: an abandoned onboarding
 * should leave no half-built account behind.
 */
export function OnboardingWizard() {
  const router = useRouter();
  const { data, loading } = useStore();
  // A restored profile that finished setup sends us straight to the dashboard.
  const restorer = useRestore();
  const actions = useActions();

  const [step, setStep] = useState<Step>(0);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(DEFAULT_HABITS.filter((h) => h.recommended).map((h) => h.key)),
  );
  const [edits, setEdits] = useState<Record<string, Partial<HabitTemplate>>>({});
  const [goalKeys, setGoalKeys] = useState<Set<string>>(new Set(['body', 'college']));
  const [editing, setEditing] = useState<HabitTemplate | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(data.profile?.display_name ?? '');
  }, [data.profile?.display_name]);

  // Someone who already finished setup has no business here.
  useEffect(() => {
    if (!loading && data.profile?.onboarded_at) router.replace('/');
  }, [data.profile?.onboarded_at, loading, router]);

  const templates = useMemo(
    () => DEFAULT_HABITS.map((t) => ({ ...t, ...edits[t.key] }) as HabitTemplate),
    [edits],
  );

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function finish() {
    setSaving(true);

    const chosen = templates.filter((t) => selected.has(t.key));
    const idByKey = new Map<string, string>();

    chosen.forEach((template, i) => {
      const id = newId();
      idByKey.set(template.key, id);
      actions.createHabit({
        id,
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
        sort_order: i * 1000,
      });
    });

    for (const goal of DEFAULT_GOALS) {
      if (!goalKeys.has(goal.key)) continue;
      const goalId = actions.createGoal({ name: goal.name, description: goal.description });
      for (const habitKey of goal.habitKeys) {
        const habitId = idByKey.get(habitKey);
        if (habitId) actions.linkGoal(goalId, { habitId });
      }
    }

    const trimmed = name.trim();
    actions.updateProfile({
      onboarded_at: new Date().toISOString(),
      ...(trimmed ? { display_name: trimmed } : {}),
      // Record the browser's zone so a future server-side feature knows which
      // day "today" means for this account.
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    });

    router.replace('/');
  }

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="px-5 sm:px-8 h-16 flex items-center justify-between shrink-0">
        <Logo size={24} />
        <div className="flex items-center gap-1.5" aria-label={`Step ${step + 1} of 3`}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              aria-hidden
              className={cn(
                'h-1 rounded-full transition-all duration-[260ms]',
                i === step ? 'w-6 bg-accent' : i < step ? 'w-1.5 bg-accent' : 'w-1.5 bg-line-strong',
              )}
            />
          ))}
        </div>
      </header>

      <main id="main" className="grow px-5 sm:px-8 pb-32">
        <div className="max-w-[34rem] mx-auto">
          {step === 0 ? (
            <div className="pt-8 sm:pt-14 animate-fade-up">
              <h1 className="text-[30px] sm:text-[36px] font-semibold tracking-tight leading-[1.1]">
                Let&rsquo;s build your system.
              </h1>
              <p className="text-[16px] text-ink-2 mt-3 leading-relaxed">
                Grind is one place for the handful of things you want to do every day — and a way to
                see, in three seconds, how today is going.
              </p>

              <div className="mt-8">
                <label htmlFor="onb-name" className="block text-[13px] font-medium text-ink-2 mb-2">
                  What should we call you?
                </label>
                <Input
                  id="onb-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your first name"
                  maxLength={60}
                  autoComplete="given-name"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setStep(1);
                  }}
                />
              </div>

              <ul className="mt-8 space-y-3">
                {[
                  'Habits, water, journalling, focus and reading in one place.',
                  'Rest days that do not break your streaks.',
                  'Saved on this device and works offline. No account needed.',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-3 text-[14.5px] text-ink-2">
                    <Check aria-hidden className="size-4 text-success shrink-0 mt-0.5" />
                    {line}
                  </li>
                ))}
              </ul>

              <p className="mt-8 text-[13.5px] text-ink-3">
                Used Grind before?{' '}
                <button type="button" onClick={restorer.choose} className="text-ink underline underline-offset-2">
                  Restore a backup
                </button>{' '}
                or{' '}
                <Link href="/login" className="text-ink underline underline-offset-2">
                  sign in
                </Link>
                .
              </p>
              {restorer.element}
            </div>
          ) : null}

          {step === 1 ? (
            <div className="pt-6 sm:pt-10 animate-fade-up">
              <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight">Choose your habits</h1>
              <p className="text-[15px] text-ink-2 mt-2 leading-relaxed">
                These are only a starting point — tap any one to edit it, and you can add, change or
                remove habits whenever you like.
              </p>

              <p className="text-[13px] text-ink-3 mt-4 tnum">{selected.size} selected</p>

              <Card className="mt-2 overflow-hidden">
                {templates.map((template) => {
                  const on = selected.has(template.key);
                  return (
                    <div
                      key={template.key}
                      className="flex items-center gap-3 pl-3 pr-2 py-2.5 border-b border-line last:border-b-0"
                    >
                      <button
                        type="button"
                        onClick={() => toggle(template.key)}
                        aria-pressed={on}
                        className="flex items-center gap-3 grow min-w-0 text-left py-1"
                      >
                        <span
                          className={cn(
                            'size-[22px] rounded-[7px] border-2 grid place-items-center shrink-0 transition-colors',
                            on ? 'bg-accent border-accent text-accent-fg' : 'border-line-strong text-transparent',
                          )}
                        >
                          <Check aria-hidden className="size-3" strokeWidth={3.4} />
                        </span>
                        <HabitIcon name={template.icon} color={template.color} size={17} />
                        <span className="min-w-0">
                          <span className={cn('block text-[15px] truncate', !on && 'text-ink-3')}>
                            {template.name}
                          </span>
                          {template.hint ? (
                            <span className="block text-[12px] text-ink-3 truncate">{template.hint}</span>
                          ) : null}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditing(template)}
                        aria-label={`Edit ${template.name}`}
                        className="size-9 rounded-full grid place-items-center text-ink-3 hover:text-ink press shrink-0"
                      >
                        <Pencil aria-hidden className="size-4" />
                      </button>
                    </div>
                  );
                })}
              </Card>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="pt-6 sm:pt-10 animate-fade-up">
              <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight">
                What are you working toward?
              </h1>
              <p className="text-[15px] text-ink-2 mt-2 leading-relaxed">
                Optional. Goals group your habits so you can see whether the daily work is moving
                something bigger. Skip this if you would rather just start.
              </p>

              <div className="mt-5 space-y-2.5">
                {DEFAULT_GOALS.map((goal) => {
                  const on = goalKeys.has(goal.key);
                  return (
                    <button
                      key={goal.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setGoalKeys((prev) => {
                          const next = new Set(prev);
                          if (next.has(goal.key)) next.delete(goal.key);
                          else next.add(goal.key);
                          return next;
                        })
                      }
                      className={cn(
                        'w-full text-left p-4 rounded-card border press transition-colors',
                        on ? 'border-ink bg-surface' : 'border-line bg-surface hover:bg-surface-2',
                      )}
                    >
                      <span className="flex items-start gap-3">
                        <span
                          className={cn(
                            'size-[22px] rounded-[7px] border-2 grid place-items-center shrink-0 mt-0.5 transition-colors',
                            on ? 'bg-accent border-accent text-accent-fg' : 'border-line-strong text-transparent',
                          )}
                        >
                          <Check aria-hidden className="size-3" strokeWidth={3.4} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[15.5px] font-medium">{goal.name}</span>
                          <span className="block text-[13px] text-ink-2 mt-0.5">{goal.description}</span>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </main>

      {/* Sticky footer so the primary action is always in thumb reach. */}
      <footer className="fixed bottom-0 inset-x-0 bg-canvas/92 backdrop-blur-xl border-t border-line pb-safe">
        <div className="max-w-[34rem] mx-auto px-5 sm:px-8 py-3.5 flex items-center gap-3">
          {step > 0 ? (
            <Button variant="ghost" size="lg" onClick={() => setStep((s) => (s - 1) as Step)}>
              Back
            </Button>
          ) : null}
          <div className="grow" />
          {step < 2 ? (
            <Button
              variant="primary"
              size="lg"
              onClick={() => setStep((s) => (s + 1) as Step)}
              disabled={step === 1 && selected.size === 0}
              className="min-w-[9rem]"
            >
              Continue
              <ArrowRight aria-hidden className="size-4" />
            </Button>
          ) : (
            <Button variant="primary" size="lg" onClick={finish} loading={saving} className="min-w-[9rem]">
              Start tracking
            </Button>
          )}
        </div>
      </footer>

      <TemplateEditor
        template={editing}
        onClose={() => setEditing(null)}
        onSave={(key, patch) => {
          setEdits((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
          setEditing(null);
        }}
      />
    </div>
  );
}

/** A trimmed-down editor: name and target only. The full editor lives in the app. */
function TemplateEditor({
  template,
  onClose,
  onSave,
}: {
  template: HabitTemplate | null;
  onClose: () => void;
  onSave: (key: string, patch: Partial<HabitTemplate>) => void;
}) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');

  useEffect(() => {
    if (!template) return;
    setName(template.name);
    setTarget(template.target_value === null ? '' : String(template.target_value));
  }, [template]);

  if (!template) return null;

  const isQuantity = template.kind === 'quantity';

  return (
    <Sheet open onClose={onClose} title="Edit habit">
      <div className="space-y-4">
        <label className="block">
          <span className="block text-[13px] font-medium text-ink-2 mb-1.5">Name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>

        {isQuantity ? (
          <label className="block">
            <span className="block text-[13px] font-medium text-ink-2 mb-1.5">
              Target{template.unit ? ` (${template.unit === '' ? 'times' : template.unit})` : ''}
            </span>
            <Input
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              inputMode="decimal"
              type="text"
              className="tnum"
            />
            <span className="block text-[12.5px] text-ink-3 mt-1.5">
              Currently {formatHabitValue(
                {
                  ...template,
                  id: '',
                  user_id: '',
                  reminder_time: null,
                  reminder_on: false,
                  sort_order: 0,
                  is_paused: false,
                  is_archived: false,
                  created_at: '',
                  updated_at: '',
                },
                Number(target) || 0,
              )}
            </span>
          </label>
        ) : null}

        <Button
          variant="primary"
          size="lg"
          block
          onClick={() => {
            const parsed = Number(target.replace(',', '.'));
            onSave(template.key, {
              name: name.trim() || template.name,
              ...(isQuantity && Number.isFinite(parsed) && parsed > 0 ? { target_value: parsed } : {}),
            });
          }}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}
