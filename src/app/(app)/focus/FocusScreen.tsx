'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, Square, Timer, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState, Segmented, Stat } from '@/components/ui/Bits';
import { Bar, Ring } from '@/components/ui/Progress';
import { Tree } from '@/components/growth/Tree';
import { growthMessage } from '@/lib/domain/growth';
import { Sheet } from '@/components/ui/Sheet';
import { Input } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { useActions } from '@/lib/store/actions';
import { useStore } from '@/lib/store/DataProvider';
import { useGrowth, useToday } from '@/lib/store/hooks';
import { formatClock, formatDuration, lastNDays } from '@/lib/domain/dates';
import type { FocusCategory } from '@/lib/types';

const CATEGORIES: { value: FocusCategory; label: string }[] = [
  { value: 'college', label: 'College' },
  { value: 'work', label: 'Work' },
  { value: 'personal', label: 'Personal' },
  { value: 'other', label: 'Other' },
];

const PRESETS = [15, 25, 45, 60];
const BREAK_MINUTES = 5;
const STORAGE_KEY = 'grind.timer.v1';

type Phase = 'idle' | 'running' | 'paused' | 'break';

interface Persisted {
  phase: Phase;
  /** Epoch ms the current run started; null when paused or idle. */
  startedAt: number | null;
  /** Seconds already banked from previous run segments. */
  elapsed: number;
  targetMinutes: number;
  category: FocusCategory;
  /** Epoch ms of the very first start, for the saved session record. */
  sessionStart: number | null;
}

const INITIAL: Persisted = {
  phase: 'idle',
  startedAt: null,
  elapsed: 0,
  targetMinutes: 25,
  category: 'college',
  sessionStart: null,
};

/**
 * The focus timer.
 *
 * Timing is derived from wall-clock timestamps rather than counted with an
 * interval. A phone that locks its screen throttles or suspends timers, so a
 * tick-counting implementation silently loses minutes; comparing `Date.now()`
 * against the recorded start survives sleep, backgrounding and reloads. The
 * state is mirrored to localStorage for the same reason — closing the tab
 * mid-session must not lose the session.
 */
export function FocusScreen() {
  const actions = useActions();
  const { data } = useStore();
  const today = useToday();
  const growth = useGrowth();

  const [state, setState] = useState<Persisted>(INITIAL);
  const [now, setNow] = useState(() => Date.now());
  const [saveOpen, setSaveOpen] = useState(false);
  const [pendingSeconds, setPendingSeconds] = useState(0);
  const [note, setNote] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const chimeRef = useRef(false);

  // Restore any timer that was running when the tab was closed.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Persisted;
        if (parsed && typeof parsed.elapsed === 'number') setState(parsed);
      }
    } catch {
      /* start fresh */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* the timer still works in memory */
    }
  }, [state, hydrated]);

  // A one-second heartbeat only while something is actually running.
  useEffect(() => {
    if (state.phase !== 'running' && state.phase !== 'break') return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [state.phase]);

  const elapsedSeconds = useMemo(() => {
    if (state.startedAt === null) return state.elapsed;
    return state.elapsed + Math.max(0, Math.floor((now - state.startedAt) / 1000));
  }, [now, state.elapsed, state.startedAt]);

  const targetSeconds = state.targetMinutes * 60;
  const breakSeconds = BREAK_MINUTES * 60;
  const limit = state.phase === 'break' ? breakSeconds : targetSeconds;
  const remaining = Math.max(0, limit - elapsedSeconds);
  const progress = limit > 0 ? Math.min(1, elapsedSeconds / limit) : 0;

  const finish = useCallback(
    (seconds: number) => {
      if (seconds < 30) {
        // Anything under half a minute is a misfire, not a session.
        setState((s) => ({ ...INITIAL, targetMinutes: s.targetMinutes, category: s.category }));
        return;
      }
      setPendingSeconds(seconds);
      setNote('');
      setSaveOpen(true);
    },
    [],
  );

  // Completion: notify if allowed, then offer to save.
  useEffect(() => {
    if (state.phase === 'running' && remaining === 0 && !chimeRef.current) {
      chimeRef.current = true;
      notify('Focus session complete', `${state.targetMinutes} minutes done. Take a break.`);
      finish(elapsedSeconds);
      setState((s) => ({ ...s, phase: 'idle', startedAt: null, elapsed: 0, sessionStart: null }));
    }
    if (state.phase === 'break' && remaining === 0) {
      notify('Break over', 'Ready for another round?');
      setState((s) => ({ ...s, phase: 'idle', startedAt: null, elapsed: 0 }));
    }
    if (state.phase === 'idle') chimeRef.current = false;
  }, [elapsedSeconds, finish, remaining, state.phase, state.targetMinutes]);

  function start() {
    const ts = Date.now();
    setNow(ts);
    chimeRef.current = false;
    setState((s) => ({
      ...s,
      phase: 'running',
      startedAt: ts,
      sessionStart: s.sessionStart ?? ts,
    }));
  }

  function pause() {
    setState((s) => ({
      ...s,
      phase: 'paused',
      elapsed: elapsedSeconds,
      startedAt: null,
    }));
  }

  function stop() {
    const seconds = elapsedSeconds;
    setState((s) => ({ ...INITIAL, targetMinutes: s.targetMinutes, category: s.category }));
    finish(seconds);
  }

  function reset() {
    setState((s) => ({ ...INITIAL, targetMinutes: s.targetMinutes, category: s.category }));
  }

  function startBreak() {
    const ts = Date.now();
    setNow(ts);
    setState((s) => ({ ...s, phase: 'break', startedAt: ts, elapsed: 0, sessionStart: null }));
  }

  function saveSession() {
    const ended = new Date();
    const started = new Date(ended.getTime() - pendingSeconds * 1000);
    actions.saveFocusSession({
      startedAt: started,
      endedAt: ended,
      seconds: pendingSeconds,
      category: state.category,
      note: note.trim() || null,
      completed: pendingSeconds >= targetSeconds,
    });
    setSaveOpen(false);
  }

  const todaySessions = useMemo(
    () =>
      data.focusSessions
        .filter((s) => s.date === today)
        .sort((a, b) => b.started_at.localeCompare(a.started_at)),
    [data.focusSessions, today],
  );

  const todayMinutes = Math.round(todaySessions.reduce((sum, s) => sum + s.duration_seconds, 0) / 60);
  const weekMinutes = useMemo(() => {
    const days = new Set(lastNDays(today, 7));
    return Math.round(
      data.focusSessions.filter((s) => days.has(s.date)).reduce((sum, s) => sum + s.duration_seconds, 0) / 60,
    );
  }, [data.focusSessions, today]);

  const running = state.phase === 'running' || state.phase === 'break';

  return (
    <div className="mx-auto w-full max-w-[720px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      <PageHeader title="Focus" subtitle={`${formatDuration(todayMinutes * 60)} today`} />

      <Card className="p-6 sm:p-8 text-center">
        <Ring
          value={progress}
          size={196}
          stroke={12}
          tone={state.phase === 'break' ? 'water' : 'accent'}
          className="mx-auto"
          label={
            <span className="text-[38px] font-semibold tnum tracking-tight">
              {formatClock(remaining)}
            </span>
          }
          sublabel={
            state.phase === 'break'
              ? 'Break'
              : state.phase === 'idle'
                ? `${state.targetMinutes} min`
                : CATEGORIES.find((c) => c.value === state.category)?.label
          }
        />

        {state.phase === 'idle' ? (
          <>
            <div className="flex justify-center gap-2 mt-6">
              {PRESETS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => setState((s) => ({ ...s, targetMinutes: minutes }))}
                  className={cn(
                    'h-10 px-4 rounded-[10px] text-[14px] font-medium press tnum',
                    state.targetMinutes === minutes
                      ? 'bg-accent text-accent-fg'
                      : 'bg-surface-2 text-ink-2 hover:text-ink',
                  )}
                >
                  {minutes}m
                </button>
              ))}
            </div>

            <div className="flex justify-center mt-4">
              <Segmented
                label="Category"
                size="sm"
                value={state.category}
                onChange={(category) => setState((s) => ({ ...s, category }))}
                options={CATEGORIES}
              />
            </div>
          </>
        ) : null}

        <div className="flex justify-center gap-3 mt-7">
          {state.phase === 'idle' ? (
            <Button variant="primary" size="lg" onClick={start} className="min-w-[10rem]">
              <Play aria-hidden className="size-4" />
              Start
            </Button>
          ) : null}

          {state.phase === 'running' || state.phase === 'break' ? (
            <Button variant="secondary" size="lg" onClick={pause}>
              <Pause aria-hidden className="size-4" />
              Pause
            </Button>
          ) : null}

          {state.phase === 'paused' ? (
            <Button variant="primary" size="lg" onClick={start}>
              <Play aria-hidden className="size-4" />
              Resume
            </Button>
          ) : null}

          {running || state.phase === 'paused' ? (
            <Button variant="secondary" size="lg" onClick={state.phase === 'break' ? reset : stop}>
              <Square aria-hidden className="size-4" />
              {state.phase === 'break' ? 'Skip' : 'Finish'}
            </Button>
          ) : null}

          {state.phase === 'paused' ? (
            <Button variant="ghost" size="lg" onClick={reset} aria-label="Discard session">
              <RotateCcw aria-hidden className="size-4" />
            </Button>
          ) : null}
        </div>

        {state.phase === 'idle' && todaySessions.length > 0 ? (
          <button
            type="button"
            onClick={startBreak}
            className="mt-4 inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"
          >
            <Coffee aria-hidden className="size-4" />
            Take a {BREAK_MINUTES} minute break
          </button>
        ) : null}
      </Card>

      {/* ---- The grove ---- */}
      <Card className="mt-4 p-5 sm:p-6 overflow-hidden">
        <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-7">
          <Tree growth={growth} size={168} className="shrink-0" />

          <div className="min-w-0 grow text-center sm:text-left">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">
              Your grove
            </p>
            <h2 className="text-[22px] font-semibold tracking-tight mt-1">{growth.stage.name}</h2>
            <p className="text-[14px] text-ink-2 mt-1.5 leading-relaxed">{growth.stage.note}</p>

            {growth.next ? (
              <div className="mt-4">
                <div className="flex items-baseline justify-between text-[12.5px] text-ink-3 tnum mb-1.5">
                  <span>{growth.stage.name}</span>
                  <span>{growth.next.name}</span>
                </div>
                <Bar value={growth.progressToNext} tone="success" />
                <p className="text-[13px] text-ink-2 mt-2">{growthMessage(growth)}</p>
              </div>
            ) : (
              <p className="text-[13px] text-success mt-3 font-medium">{growthMessage(growth)}</p>
            )}

            <div className="flex flex-wrap justify-center sm:justify-start gap-x-6 gap-y-2 mt-5 pt-4 border-t border-line">
              <Stat value={formatDuration(growth.totalMinutes * 60)} label="Total focus" />
              <Stat value={formatDuration(weekMinutes * 60)} label="Last 7 days" />
              <Stat value={growth.activeDays} label="Days focused" />
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 mt-3">
        <Card inset>
          <Stat value={formatDuration(todayMinutes * 60)} label="Today" />
        </Card>
        <Card inset>
          <Stat value={todaySessions.length} label="Sessions today" />
        </Card>
      </div>

      <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3 mt-7 mb-2.5">
        Today&rsquo;s sessions
      </h2>
      <Card className="overflow-hidden">
        {todaySessions.length === 0 ? (
          <EmptyState
            icon={<Timer aria-hidden className="size-5" />}
            title="No sessions yet"
            message="Finished sessions land here and feed your Productive work habit automatically."
          />
        ) : (
          todaySessions.map((session) => (
            <div key={session.id} className="flex items-center gap-3 px-4 py-3 border-b border-line last:border-b-0">
              <span className="text-[13px] text-ink-3 tnum w-14 shrink-0">
                {new Date(session.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
              <span className="min-w-0 grow">
                <span className="block text-[15px] font-medium tnum">
                  {formatDuration(session.duration_seconds)}
                </span>
                <span className="block text-[12.5px] text-ink-3 truncate">
                  {CATEGORIES.find((c) => c.value === session.category)?.label}
                  {session.note ? ` · ${session.note}` : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={() => actions.deleteFocusSession(session.id)}
                aria-label={`Delete ${formatDuration(session.duration_seconds)} session`}
                className="size-9 rounded-full grid place-items-center text-ink-3 hover:text-danger press shrink-0"
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            </div>
          ))
        )}
      </Card>

      <div className="h-8" />

      <Sheet
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save this session"
        description={`${formatDuration(pendingSeconds)} of focus.`}
      >
        <div className="space-y-4">
          <div>
            <p className="text-[13px] font-medium text-ink-2 mb-2">What was it for?</p>
            <Segmented
              label="Category"
              value={state.category}
              onChange={(category) => setState((s) => ({ ...s, category }))}
              options={CATEGORIES}
            />
          </div>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (optional)"
            aria-label="Session note"
          />
          <div className="flex gap-2">
            <Button variant="secondary" size="md" block onClick={() => setSaveOpen(false)}>
              Discard
            </Button>
            <Button variant="primary" size="md" block onClick={saveSession}>
              Save
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}

/**
 * Best-effort completion notice.
 *
 * Only fires when permission has already been granted — this never prompts, and
 * it only works while the tab is alive. Genuinely scheduled reminders that fire
 * with the app closed need push infrastructure; see the README.
 */
function notify(title: string, body: string): void {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    new Notification(title, { body, icon: '/icons/icon-192.png', tag: 'grind-focus' });
  } catch {
    /* notifications are a nicety, never a requirement */
  }
}
