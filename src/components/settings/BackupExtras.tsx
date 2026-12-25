'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useStore } from '@/lib/store/DataProvider';
import {
  autoBackupStatus,
  chooseBackupFile,
  onAutoBackupChange,
  resumeAutoBackup,
  stopAutoBackup,
  type AutoBackupStatus,
} from '@/lib/store/autobackup';
import { listCopies, type Copy } from '@/lib/store/history';
import { hasUserContent } from '@/lib/store/sync';
import { daysBetween, todayISO, toISODate } from '@/lib/domain/dates';

/** A backup file that updates itself, where the browser can do that. */
export function AutoBackup() {
  const { data, markBackedUp } = useStore();
  const toast = useToast();
  const [status, setStatus] = useState<AutoBackupStatus | null>(null);

  const check = useCallback(() => void autoBackupStatus().then(setStatus), []);
  useEffect(() => {
    check();
    return onAutoBackupChange(check);
  }, [check]);

  async function run(action: () => Promise<boolean>) {
    try {
      if (await action()) markBackedUp();
    } catch {
      toast.error('Could not use that file. Try another one.');
    }
    check();
  }

  if (!status) return null;
  const empty = !hasUserContent(data);

  return (
    <div className="pt-4 border-t border-line">
      <p className="text-[14px]">Automatic backup</p>
      {status.state === 'unsupported' ? (
        <p className="text-[13px] text-ink-2 mt-0.5 leading-relaxed">
          This browser cannot update a file on its own. Tap “Back up” now and then, or open Grind in Chrome or Edge on a
          computer.
        </p>
      ) : (
        <>
          <p className="text-[13px] text-ink-2 mt-0.5 leading-relaxed break-words" role="status">
            {status.state === 'off'
              ? empty
                ? 'Add something first. To recover old data, use “Restore”.'
                : 'Pick a file once and Grind keeps it up to date. It is not password protected. A synced folder such as Drive or OneDrive keeps a copy off this device.'
              : status.state === 'on'
                ? `Keeping ${status.name} up to date while Grind is open.`
                : status.state === 'paused'
                  ? `Paused. Your browser needs permission to write ${status.name} again.`
                  : `Could not write ${status.name}. It may have been moved or deleted.`}
          </p>
          <div className="flex gap-2 mt-2.5">
            {status.state === 'paused' ? (
              <Button variant="primary" size="sm" onClick={() => void run(() => resumeAutoBackup(data))}>
                Resume
              </Button>
            ) : null}
            {status.state === 'off' || status.state === 'error' ? (
              <Button variant="secondary" size="sm" disabled={empty} onClick={() => void run(() => chooseBackupFile(data))}>
                Choose a file
              </Button>
            ) : null}
            {status.state !== 'off' ? (
              <Button variant="ghost" size="sm" onClick={() => void stopAutoBackup()}>
                Stop
              </Button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

function when(at: number): string {
  const days = daysBetween(toISODate(new Date(at)), todayISO());
  const time = new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (days <= 0) return `Today, ${time}`;
  return days === 1 ? `Yesterday, ${time}` : new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** The daily copies on this device. Bringing one back only adds; it never removes. */
export function EarlierCopies() {
  const { restore } = useStore();
  const toast = useToast();
  const [copies, setCopies] = useState<Copy[]>([]);

  useEffect(() => {
    void listCopies().then(setCopies);
  }, []);

  if (copies.length === 0) return null;

  return (
    <details className="pt-3 border-t border-line">
      <summary className="text-[14px] cursor-pointer py-1">Earlier copies on this device</summary>
      <p className="text-[13px] text-ink-2 mt-1 mb-2 leading-relaxed">
        Bringing one back restores things deleted since then. It does not undo edits.
      </p>
      <ul>
        {copies.map((copy) => (
          <li key={copy.key} className="flex items-center justify-between gap-3">
            <span className="text-[13.5px]">
              {when(copy.at)}
              <span className="text-ink-3">, {copy.data.habits.length} habits, {copy.data.tasks.length} tasks</span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const added = restore(copy.data);
                toast.success(added > 0 ? `Brought back ${added} items.` : 'Nothing from that copy is missing.');
              }}
            >
              Bring back
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
