'use client';

import { useState } from 'react';
import { Download, HardDrive, ShieldCheck, Smartphone, Upload } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/Bits';
import { useToast } from '@/components/ui/Toast';
import { useStore } from '@/lib/store/DataProvider';
import { useInstall } from '@/components/system/install';
import { useRestore } from '@/components/system/useRestore';
import { AutoBackup, EarlierCopies } from './BackupExtras';
import { createBackup } from '@/lib/domain/backup';
import { downloadFile, exportFilename, habitHistoryCSV, journalCSV, tasksCSV, waterCSV } from '@/lib/domain/export';
import { daysBetween, todayISO, toISODate } from '@/lib/domain/dates';

/** "today", "3 days ago", or "never". */
export function ago(iso: string | null): string {
  if (!iso) return 'never';
  const days = daysBetween(toISODate(new Date(iso)), todayISO());
  if (days <= 0) return 'today';
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** Where the data lives, how safe it is, and how to copy it out. */
export function DataSection() {
  const { data, persisted, lastBackupAt, markBackedUp } = useStore();
  const { installed, ios, canPrompt, install } = useInstall();
  const toast = useToast();
  const restorer = useRestore();

  const [backupOpen, setBackupOpen] = useState(false);
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const days = new Set(data.habitEntries.map((e) => e.date)).size;

  async function backUp() {
    if (protect && password.length < 6) {
      setError('Use at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const contents = await createBackup(data, protect ? password : undefined);
      downloadFile(exportFilename('json', protect ? 'grind-backup-locked' : 'grind-backup'), contents, 'application/json');
      markBackedUp();
      setBackupOpen(false);
      setPassword('');
      toast.success('Backup saved. Keep a copy somewhere other than this device.');
    } finally {
      setBusy(false);
    }
  }

  function exportCSV(kind: 'habits' | 'water' | 'tasks' | 'journal') {
    const contents = { habits: habitHistoryCSV, water: waterCSV, tasks: tasksCSV, journal: journalCSV }[kind](data);
    if (!contents) {
      toast.show('Nothing to export yet.');
      return;
    }
    downloadFile(exportFilename('csv', `grind-${kind}`), contents, 'text/csv');
  }

  return (
    <section className="mb-6">
      <h2 className="text-[14px] font-semibold text-ink-2 mb-2.5">Your data</h2>
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3">
          <span className="size-10 shrink-0 rounded-[12px] bg-success-soft text-success grid place-items-center">
            {persisted ? <ShieldCheck aria-hidden className="size-5" /> : <HardDrive aria-hidden className="size-5" />}
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-medium">Saved on this device</p>
            <p className="text-[13px] text-ink-2 mt-0.5 leading-relaxed">
              {days > 0 ? `${days} day${days === 1 ? '' : 's'} of history. ` : ''}
              {persisted
                ? 'The browser will not clear it to free space.'
                : 'The browser may clear it if storage runs low. Installing the app protects it.'}
            </p>
          </div>
        </div>

        {!installed ? (
          <div className="rounded-[12px] bg-surface-2 p-3.5">
            <p className="text-[14px] font-medium inline-flex items-center gap-2">
              <Smartphone aria-hidden className="size-4" />
              Install Grind
            </p>
            {canPrompt ? (
              <Button variant="primary" size="sm" className="mt-2" onClick={() => void install()}>
                Add to home screen
              </Button>
            ) : (
              <p className="text-[13px] text-ink-2 mt-1 leading-relaxed">
                {ios
                  ? 'In Safari: tap Share, then “Add to Home Screen”. iPhones delete unused website data after a week unless you do.'
                  : 'Use your browser menu and choose “Install app” or “Add to home screen”.'}
              </p>
            )}
          </div>
        ) : null}

        <div className="pt-4 border-t border-line">
          <div className="flex items-center justify-between gap-3 mb-3">
            <p className="text-[14px]">Backup file</p>
            <p className="text-[12.5px] text-ink-3">Last saved {ago(lastBackupAt)}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="primary" onClick={() => { setError(null); setBackupOpen(true); }}>
              <Download aria-hidden className="size-4" />
              Back up
            </Button>
            <Button variant="secondary" onClick={restorer.choose} loading={restorer.busy}>
              <Upload aria-hidden className="size-4" />
              Restore
            </Button>
          </div>
        </div>

        <AutoBackup />
        <EarlierCopies />

        <div className="pt-3 border-t border-line">
          <p className="text-[12.5px] text-ink-3 mb-1.5">Spreadsheet export</p>
          <div className="grid grid-cols-4 gap-1">
            {(['habits', 'water', 'tasks', 'journal'] as const).map((kind) => (
              <Button key={kind} variant="ghost" size="sm" className="capitalize" onClick={() => exportCSV(kind)}>
                {kind}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      <Sheet open={backupOpen} onClose={() => setBackupOpen(false)} title="Back up your data">
        <p className="text-[14px] text-ink-2 leading-relaxed mb-3">
          Downloads one file with everything. Restoring it on any device brings it all back.
        </p>
        <Switch
          id="backup-protect"
          checked={protect}
          onChange={(v) => { setProtect(v); setError(null); }}
          label="Protect with a password"
          description="Encrypts the file. A forgotten password cannot be recovered."
        />
        {protect ? (
          <Input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            aria-label="Backup password"
            className="mt-3"
          />
        ) : null}
        {error ? <p role="alert" className="text-[13px] text-danger mt-2">{error}</p> : null}
        <Button variant="primary" size="lg" block className="mt-4" loading={busy} onClick={() => void backUp()}>
          Download backup
        </Button>
      </Sheet>

      {restorer.element}
    </section>
  );
}
