'use client';

import { useEffect, useState } from 'react';
import { Bell, ChevronRight, Monitor, Moon, Sun, TriangleAlert } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Segmented, Switch } from '@/components/ui/Bits';
import { Sheet, ConfirmSheet } from '@/components/ui/Sheet';
import { VacationSheet } from '@/components/settings/VacationSheet';
import { useToast } from '@/components/ui/Toast';
import { useStore } from '@/lib/store/DataProvider';
import { useActions } from '@/lib/store/actions';
import { useToday } from '@/lib/store/hooks';
import { getSupabase } from '@/lib/supabase/client';
import { authErrorMessage, emailSchema, passwordSchema } from '@/lib/auth/validation';
import { DataSection } from '@/components/settings/DataSection';
import { CloudSection } from '@/components/settings/CloudSection';
import { notify } from '@/lib/notify';
import {
  applyMotion,
  applyTheme,
  readTheme,
  type ThemeChoice,
} from '@/components/system/ThemeScript';
import { addDays } from '@/lib/domain/dates';

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <h2 className="text-[14px] font-semibold text-ink-2 mb-2.5">{title}</h2>
      <Card className="p-4 sm:p-5">
        {description ? <p className="text-[13px] text-ink-2 mb-4 leading-relaxed">{description}</p> : null}
        {children}
      </Card>
    </section>
  );
}

export function SettingsScreen() {
  const { data, email, cloud, eraseDevice } = useStore();
  const actions = useActions();
  const toast = useToast();
  const today = useToday();

  const [theme, setTheme] = useState<ThemeChoice>('system');
  const [name, setName] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [vacationOpen, setVacationOpen] = useState(false);
  const [notifState, setNotifState] = useState<NotificationPermission | 'unsupported'>('default');

  const profile = data.profile;

  useEffect(() => setTheme(readTheme()), []);
  useEffect(() => setName(profile?.display_name ?? ''), [profile?.display_name]);
  useEffect(() => {
    setNotifState(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  }, []);

  function onThemeChange(next: ThemeChoice) {
    setTheme(next);
    applyTheme(next);
    actions.updateProfile({ theme: next });
  }

  async function requestNotifications() {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    setNotifState(result);
    if (result === 'granted') {
      void notify('Reminders are on', 'You will get a nudge while Grind is open.');
    }
  }

  const vacationOn = Boolean(profile?.vacation_until && profile.vacation_until >= today);
  const paused = data.habits.filter((h) => h.is_paused && !h.is_archived);
  const pausedCount = paused.length;

  function resumeAll() {
    for (const habit of paused) actions.updateHabit(habit, { is_paused: false });
    toast.success('Everything is running again.');
  }

  return (
    <div className="mx-auto w-full max-w-[720px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      <PageHeader title="Settings" />

      <DataSection />
      <CloudSection onChangeEmail={() => setEmailOpen(true)} onChangePassword={() => setPasswordOpen(true)} />

      <Section title="You">
        <div className="space-y-4">
          <Field label="Display name" hint="Used in the greeting on your dashboard.">
            {({ id }) => (
              <Input
                id={id}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => {
                  const trimmed = name.trim();
                  if (trimmed !== (profile?.display_name ?? '')) {
                    actions.updateProfile({ display_name: trimmed || null });
                  }
                }}
                maxLength={60}
                placeholder="Your name"
              />
            )}
          </Field>
        </div>
      </Section>

      {/* ---- Appearance ---- */}
      <Section title="Appearance">
        <div className="space-y-5">
          <div>
            <p className="text-[13px] font-medium text-ink-2 mb-2">Theme</p>
            <Segmented
              label="Theme"
              value={theme}
              onChange={onThemeChange}
              options={[
                { value: 'light', label: <><Sun aria-hidden className="size-4 inline mr-1.5" />Light</> , srLabel: 'Light' },
                { value: 'dark', label: <><Moon aria-hidden className="size-4 inline mr-1.5" />Dark</>, srLabel: 'Dark' },
                { value: 'system', label: <><Monitor aria-hidden className="size-4 inline mr-1.5" />System</>, srLabel: 'System' },
              ]}
            />
          </div>

          <Switch
            id="reduce-motion"
            checked={profile?.reduce_motion ?? false}
            onChange={(next) => {
              applyMotion(next);
              actions.updateProfile({ reduce_motion: next });
            }}
            label="Reduce motion"
            description="Removes the completion animations. Your system setting is always respected too."
          />

          <div>
            <p className="text-[13px] font-medium text-ink-2 mb-2">Week starts on</p>
            <Segmented
              label="Week starts on"
              value={String(profile?.week_starts_on ?? 1)}
              onChange={(v) => actions.updateProfile({ week_starts_on: Number(v) })}
              options={[
                { value: '1', label: 'Monday' },
                { value: '0', label: 'Sunday' },
                { value: '6', label: 'Saturday' },
              ]}
            />
          </div>
        </div>
      </Section>

      {/* ---- Habits ---- */}
      <Section title="Habits">
        <div className="space-y-5">
          <Switch
            id="daily-score"
            checked={profile?.show_daily_score ?? true}
            onChange={(next) => actions.updateProfile({ show_daily_score: next })}
            label="Show the daily score"
            description="A single percentage on your dashboard. Turn it off if a number makes the day feel like a test."
          />

          <div className="pt-4 border-t border-line">
            {vacationOn ? (
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[15px]">Vacation mode is on</p>
                  <p className="text-[13px] text-ink-2 mt-0.5">
                    Every habit counts as a rest day until {profile?.vacation_until}.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => actions.updateProfile({ vacation_until: null })}
                >
                  End now
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setVacationOpen(true)}
                className="w-full text-left flex items-start justify-between gap-4 press"
              >
                <span className="min-w-0">
                  <span className="block text-[15px]">Taking a break</span>
                  <span className="block text-[13px] text-ink-2 mt-0.5 leading-relaxed">
                    Pause a few habits, or switch everything off for a while. Streaks survive
                    either way.
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-[18px] text-ink-3 shrink-0 mt-1" />
              </button>
            )}

            {pausedCount > 0 ? (
              <div className="flex items-center justify-between gap-4 mt-4 pt-4 border-t border-line">
                <p className="text-[14px] text-ink-2">
                  {pausedCount} habit{pausedCount === 1 ? ' is' : 's are'} paused.
                </p>
                <Button variant="secondary" size="sm" onClick={resumeAll}>
                  Resume all
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </Section>

      {/* ---- Notifications ---- */}
      <Section
        title="Notifications"
        description="Set a reminder time on any habit. Grind sends it while the app is open or recently used; it cannot wake a fully closed app."
      >
        {notifState === 'unsupported' ? (
          <p className="text-[14px] text-ink-2">This browser does not support notifications.</p>
        ) : notifState === 'granted' ? (
          <p className="text-[14px] text-success inline-flex items-center gap-2">
            <Bell aria-hidden className="size-4" />
            Notifications are enabled on this device.
          </p>
        ) : notifState === 'denied' ? (
          <p className="text-[14px] text-ink-2">
            Notifications are blocked for this site. You can re-enable them in your browser settings.
          </p>
        ) : (
          <Button variant="secondary" onClick={() => void requestNotifications()}>
            <Bell aria-hidden className="size-4" />
            Enable notifications
          </Button>
        )}
      </Section>

      {/* ---- Danger zone ---- */}
      <section className="mb-6">
        <h2 className="text-[14px] font-semibold text-danger mb-2.5">
          Danger zone
        </h2>
        <Card className="p-4 sm:p-5 border-danger/30 space-y-4">
          <div className="flex items-start gap-3">
            <TriangleAlert aria-hidden className="size-5 text-danger shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[15px] font-medium">Erase this device</p>
              <p className="text-[13px] text-ink-2 mt-1 leading-relaxed">
                Removes all Grind data from this device and signs out. Back up first if you might want it.
                {cloud !== 'off' ? ' Your cloud account is not touched.' : ''}
              </p>
              <Button variant="secondary" size="sm" className="mt-3 text-danger" onClick={() => setEraseOpen(true)}>
                Erase this device
              </Button>
            </div>
          </div>
          {cloud === 'on' ? (
            <div className="flex items-start gap-3 pt-4 border-t border-line">
              <TriangleAlert aria-hidden className="size-5 text-danger shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-[15px] font-medium">Delete your account</p>
                <p className="text-[13px] text-ink-2 mt-1 leading-relaxed">
                  Permanently removes the account, its cloud copy and this device&apos;s data.
                </p>
                <Button variant="danger" size="sm" className="mt-3" onClick={() => setDeleteOpen(true)}>
                  Delete account
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      </section>

      <div className="h-8" />

      <ChangePasswordSheet open={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <ChangeEmailSheet open={emailOpen} onClose={() => setEmailOpen(false)} current={email} />
      <DeleteAccountSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} />
      <ConfirmSheet
        open={eraseOpen}
        onClose={() => setEraseOpen(false)}
        onConfirm={() => void eraseDevice()}
        title="Erase everything on this device?"
        message="Habits, history, tasks and journal on this device will be gone. Without a backup file or cloud backup they cannot be recovered."
        confirmLabel="Erase"
      />
      <VacationSheet open={vacationOpen} onClose={() => setVacationOpen(false)} />
    </div>
  );
}

function ChangePasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setPassword('');
      setError(null);
    }
  }, [open]);

  async function save() {
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Use at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const { error: updateError } = await getSupabase().auth.updateUser({ password: parsed.data });
      if (updateError) {
        setError(authErrorMessage(updateError));
        return;
      }
      toast.success('Password updated');
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Change password">
      <Field label="New password" error={error} hint="At least 8 characters.">
        {({ id }) => (
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </Field>
      <Button variant="primary" size="lg" block className="mt-4" loading={loading} onClick={() => void save()}>
        Update password
      </Button>
    </Sheet>
  );
}

function ChangeEmailSheet({
  open,
  onClose,
  current,
}: {
  open: boolean;
  onClose: () => void;
  current: string | null;
}) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setEmail('');
      setError(null);
    }
  }, [open]);

  async function save() {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid email.');
      return;
    }
    setLoading(true);
    try {
      const { error: updateError } = await getSupabase().auth.updateUser({ email: parsed.data });
      if (updateError) {
        setError(authErrorMessage(updateError));
        return;
      }
      toast.success('Check both inboxes to confirm the change');
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Change email"
      description={current ? `Currently ${current}.` : undefined}
    >
      <Field
        label="New email"
        error={error}
        hint="Supabase sends a confirmation link to both the old and the new address."
      >
        {({ id }) => (
          <Input
            id={id}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </Field>
      <Button variant="primary" size="lg" block className="mt-4" loading={loading} onClick={() => void save()}>
        Send confirmation
      </Button>
    </Sheet>
  );
}

function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const { eraseDevice } = useStore();
  const [confirmText, setConfirmText] = useState('');
  const [loading, setLoading] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);

  useEffect(() => {
    if (open) setConfirmText('');
  }, [open]);

  async function destroy() {
    setLoading(true);
    try {
      // Runs as SECURITY DEFINER and takes the user id from the JWT, never from
      // an argument, so it can only ever delete the caller's own account.
      const { error } = await getSupabase().rpc('delete_own_account');
      if (error) {
        toast.error(error.message);
        return;
      }
      await eraseDevice();
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Sheet open={open} onClose={onClose} title="Delete your account">
        <p className="text-[15px] text-ink-2 leading-relaxed">
          This removes your account and everything in it — habits, history, tasks, journal entries,
          books and focus sessions. It cannot be undone.
        </p>
        <Field label={<>Type <span className="font-mono">DELETE</span> to confirm</>} className="mt-4">
          {({ id }) => (
            <Input
              id={id}
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              placeholder="DELETE"
            />
          )}
        </Field>
        <Button
          variant="danger"
          size="lg"
          block
          className="mt-4"
          disabled={confirmText.trim().toUpperCase() !== 'DELETE'}
          onClick={() => setFinalOpen(true)}
        >
          Delete my account
        </Button>
      </Sheet>

      <ConfirmSheet
        open={finalOpen}
        onClose={() => setFinalOpen(false)}
        onConfirm={() => void destroy()}
        title="Last chance"
        message="Everything will be permanently deleted right now."
        confirmLabel="Delete forever"
        loading={loading}
      />
    </>
  );
}
