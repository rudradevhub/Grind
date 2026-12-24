'use client';

import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Sheet, ConfirmSheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { Segmented, Switch } from '@/components/ui/Bits';
import { HabitIcon, ICON_NAMES } from '@/components/ui/HabitIcon';
import { HABIT_COLORS } from '@/lib/domain/defaultHabits';
import { weekdayNarrow, weekdayOrder } from '@/lib/domain/dates';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import type { Habit, HabitKind, HabitSchedule } from '@/lib/types';

const UNITS = [
  { value: 'min', label: 'Minutes' },
  { value: 'ml', label: 'Millilitres' },
  { value: 'pages', label: 'Pages' },
  { value: '', label: 'Times' },
  { value: 'km', label: 'Kilometres' },
  { value: 'g', label: 'Grams' },
];

export interface HabitDraft {
  name: string;
  icon: string;
  color: string;
  kind: HabitKind;
  direction: 'at_least' | 'at_most';
  target_value: number | null;
  unit: string | null;
  schedule: HabitSchedule;
  days_of_week: number[];
  weekly_target: number | null;
  /** "HH:MM", or empty for no reminder. */
  reminder: string;
}

export function draftFrom(habit: Habit): HabitDraft {
  return {
    name: habit.name,
    icon: habit.icon,
    color: habit.color,
    kind: habit.kind,
    direction: habit.direction,
    target_value: habit.target_value,
    unit: habit.unit,
    schedule: habit.schedule,
    days_of_week: habit.days_of_week,
    weekly_target: habit.weekly_target,
    reminder: habit.reminder_on ? (habit.reminder_time?.slice(0, 5) ?? '') : '',
  };
}

const BLANK: HabitDraft = {
  name: '',
  icon: 'circle',
  color: 'neutral',
  kind: 'binary',
  direction: 'at_least',
  target_value: null,
  unit: null,
  schedule: 'daily',
  days_of_week: [],
  weekly_target: null,
  reminder: '',
};

/**
 * Create or edit a habit.
 *
 * The form is progressive: everything past name and type is only shown when the
 * chosen type actually needs it, so making a simple habit stays a two-field job
 * while the full model — targets, directions, weekly frequencies — is still
 * reachable without a second screen.
 */
export function HabitEditor({
  open,
  onClose,
  habit,
}: {
  open: boolean;
  onClose: () => void;
  habit?: Habit | null;
}) {
  const actions = useActions();
  const { data } = useStore();
  const [draft, setDraft] = useState<HabitDraft>(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const weekStartsOn = data.profile?.week_starts_on ?? 1;
  const editing = Boolean(habit);
  const derived = Boolean(habit?.special_kind);

  useEffect(() => {
    if (!open) return;
    setDraft(habit ? draftFrom(habit) : BLANK);
    setError(null);
  }, [habit, open]);

  const patch = (next: Partial<HabitDraft>) => setDraft((prev) => ({ ...prev, ...next }));

  function onKindChange(kind: HabitKind) {
    if (kind === 'quantity') {
      patch({
        kind,
        target_value: draft.target_value ?? 1,
        unit: draft.unit ?? '',
      });
    } else {
      patch({ kind, target_value: null, unit: null, direction: 'at_least' });
    }
  }

  function onScheduleChange(schedule: HabitSchedule) {
    if (schedule === 'weekly') {
      patch({ schedule, weekly_target: draft.weekly_target ?? 3, days_of_week: [] });
    } else if (schedule === 'days_of_week') {
      patch({
        schedule,
        days_of_week: draft.days_of_week.length > 0 ? draft.days_of_week : [1, 2, 3, 4, 5],
        weekly_target: null,
      });
    } else {
      patch({ schedule, days_of_week: [], weekly_target: null });
    }
  }

  function save() {
    const name = draft.name.trim();
    if (!name) {
      setError('Give the habit a name.');
      return;
    }
    if (draft.kind === 'quantity' && (!draft.target_value || draft.target_value <= 0)) {
      setError('Set a target greater than zero.');
      return;
    }
    if (draft.schedule === 'days_of_week' && draft.days_of_week.length === 0) {
      setError('Pick at least one day.');
      return;
    }

    const payload = {
      name,
      icon: draft.icon,
      color: draft.color,
      kind: draft.kind,
      direction: draft.direction,
      target_value: draft.kind === 'quantity' ? draft.target_value : null,
      unit: draft.kind === 'quantity' ? (draft.unit ?? '') : null,
      schedule: draft.schedule,
      days_of_week: draft.schedule === 'days_of_week' ? draft.days_of_week : [],
      weekly_target: draft.schedule === 'weekly' ? draft.weekly_target : null,
      reminder_time: draft.reminder || null,
      reminder_on: Boolean(draft.reminder),
    };
    // Ask for permission at the moment it becomes relevant.
    if (draft.reminder && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission();
    }

    if (habit) actions.updateHabit(habit, payload);
    else actions.createHabit(payload);
    onClose();
  }

  const iconChoices = useMemo(() => ICON_NAMES, []);

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={editing ? 'Edit habit' : 'New habit'}
        size="lg"
        footer={
          <div className="flex gap-2">
            {editing ? (
              <Button
                variant="ghost"
                size="md"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete habit"
                className="text-danger"
              >
                <Trash2 aria-hidden className="size-4" />
              </Button>
            ) : null}
            <Button variant="secondary" size="md" onClick={onClose} className="grow">
              Cancel
            </Button>
            <Button variant="primary" size="md" onClick={save} className="grow">
              {editing ? 'Save' : 'Add habit'}
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          <Field label="Name" error={error && !draft.name.trim() ? error : null}>
            {({ id }) => (
              <Input
                id={id}
                value={draft.name}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="e.g. Morning walk"
                maxLength={80}
                autoFocus={!editing}
              />
            )}
          </Field>

          {/* ---- Icon + colour ---- */}
          <div>
            <p className="text-[13px] font-medium text-ink-2 mb-2">Icon</p>
            <div className="flex flex-wrap gap-1.5">
              {iconChoices.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => patch({ icon: name })}
                  aria-label={`Icon ${name}`}
                  aria-pressed={draft.icon === name}
                  className={cn(
                    'size-10 rounded-[10px] grid place-items-center press border',
                    draft.icon === name ? 'border-ink bg-surface-2' : 'border-transparent bg-surface-2',
                  )}
                >
                  <HabitIcon name={name} color={draft.color} size={17} />
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[13px] font-medium text-ink-2 mb-2">Colour</p>
            <div className="flex flex-wrap gap-2">
              {HABIT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => patch({ color })}
                  aria-label={`Colour ${color}`}
                  aria-pressed={draft.color === color}
                  className={cn(
                    'size-8 rounded-full grid place-items-center border-2 press',
                    draft.color === color ? 'border-ink' : 'border-transparent',
                  )}
                >
                  <span
                    className="size-5 rounded-full"
                    style={{ background: `var(--hc-${color})` }}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* ---- Type ---- */}
          {derived ? (
            <p className="text-[13px] text-ink-2 bg-surface-2 rounded-ctl px-3.5 py-3 leading-relaxed">
              This habit is connected to a tracker, so its type cannot be changed. You can still
              rename it, restyle it and adjust the target.
            </p>
          ) : (
            <div>
              <p className="text-[13px] font-medium text-ink-2 mb-2">Type</p>
              <Segmented
                label="Habit type"
                value={draft.kind}
                onChange={onKindChange}
                options={[
                  { value: 'binary', label: 'Do it' },
                  { value: 'quantity', label: 'Measure' },
                  { value: 'avoid', label: 'Avoid' },
                ]}
              />
              <p className="text-[12.5px] text-ink-3 mt-2">
                {draft.kind === 'binary'
                  ? 'A simple done or not done.'
                  : draft.kind === 'quantity'
                    ? 'Track a number against a target.'
                    : 'Something you want to stay away from. Kept or broken.'}
              </p>
            </div>
          )}

          {/* ---- Target ---- */}
          {draft.kind === 'quantity' ? (
            <div className="space-y-4">
              <div>
                <p className="text-[13px] font-medium text-ink-2 mb-2">Goal direction</p>
                <Segmented
                  label="Goal direction"
                  value={draft.direction}
                  onChange={(direction) => patch({ direction })}
                  options={[
                    { value: 'at_least', label: 'At least' },
                    { value: 'at_most', label: 'At most' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Target">
                  {({ id }) => (
                    <Input
                      id={id}
                      value={draft.target_value ?? ''}
                      onChange={(e) => {
                        const parsed = Number(e.target.value.replace(',', '.'));
                        patch({ target_value: Number.isFinite(parsed) ? parsed : null });
                      }}
                      inputMode="decimal"
                      type="text"
                      placeholder="0"
                      className="tnum"
                    />
                  )}
                </Field>
                <Field label="Unit">
                  {({ id }) => (
                    <Select
                      id={id}
                      value={draft.unit ?? ''}
                      onChange={(e) => patch({ unit: e.target.value })}
                    >
                      {UNITS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.label}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              </div>
              {error && draft.name.trim() ? <p className="text-[13px] text-danger">{error}</p> : null}
            </div>
          ) : null}

          {/* ---- Schedule ---- */}
          <div>
            <p className="text-[13px] font-medium text-ink-2 mb-2">How often</p>
            <Segmented
              label="Schedule"
              value={draft.schedule}
              onChange={onScheduleChange}
              options={[
                { value: 'daily', label: 'Every day' },
                { value: 'days_of_week', label: 'Certain days' },
                { value: 'weekly', label: 'Times a week' },
              ]}
              size="sm"
            />

            {draft.schedule === 'days_of_week' ? (
              <div className="flex gap-1.5 mt-3">
                {weekdayOrder(weekStartsOn).map((dow) => {
                  const active = draft.days_of_week.includes(dow);
                  return (
                    <button
                      key={dow}
                      type="button"
                      aria-pressed={active}
                      aria-label={`Day ${dow}`}
                      onClick={() =>
                        patch({
                          days_of_week: active
                            ? draft.days_of_week.filter((d) => d !== dow)
                            : [...draft.days_of_week, dow].sort((a, b) => a - b),
                        })
                      }
                      className={cn(
                        'flex-1 h-10 rounded-[10px] text-[13px] font-medium press',
                        active ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-ink-2',
                      )}
                    >
                      {weekdayNarrow(dow)}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {draft.schedule === 'weekly' ? (
              <div className="flex gap-1.5 mt-3">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={draft.weekly_target === n}
                    onClick={() => patch({ weekly_target: n })}
                    className={cn(
                      'flex-1 h-10 rounded-[10px] text-[13px] font-medium press tnum',
                      draft.weekly_target === n ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-ink-2',
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
            ) : null}

            <p className="text-[12.5px] text-ink-3 mt-2">
              {draft.schedule === 'weekly'
                ? `Any ${draft.weekly_target ?? 3} days of the week. Missing one day is fine as long as you hit the total.`
                : draft.schedule === 'days_of_week'
                  ? 'Other days are left out of your score entirely.'
                  : 'Expected every day.'}
            </p>
          </div>

          {/* ---- Reminder ---- */}
          <Field label="Reminder" hint="Only if it is still open at this time. Leave empty for none.">
            {({ id }) => (
              <div className="flex gap-2">
                <Input
                  id={id}
                  type="time"
                  value={draft.reminder}
                  onChange={(e) => patch({ reminder: e.target.value })}
                  className="tnum"
                />
                {draft.reminder ? (
                  <Button variant="ghost" onClick={() => patch({ reminder: '' })}>
                    Clear
                  </Button>
                ) : null}
              </div>
            )}
          </Field>

          {/* ---- Pause ---- */}
          {habit ? (
            <div className="pt-4 border-t border-line">
              <Switch
                id="habit-paused"
                checked={habit.is_paused}
                onChange={(next) => actions.updateHabit(habit, { is_paused: next })}
                label="Pause this habit"
                description="Hidden from today and left out of your score, without losing its history."
              />
            </div>
          ) : null}
        </div>
      </Sheet>

      {habit ? (
        <ConfirmSheet
          open={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => {
            actions.deleteHabit(habit);
            setConfirmDelete(false);
            onClose();
          }}
          title={`Delete ${habit.name}?`}
          message="This also deletes every day you logged for it. If you just want it off your dashboard, archive it instead — that keeps the history."
          confirmLabel="Delete permanently"
        />
      ) : null}
    </>
  );
}
