'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { HardDriveDownload, X } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { useStore } from '@/lib/store/DataProvider';

const KEY = 'grind.nudge.backup';
const DAY = 86_400_000;

/**
 * A device-only user with real history and no recent backup is one lost phone
 * away from starting over. Say so once a week, quietly.
 */
export function BackupNudge() {
  const { cloud, lastBackupAt, data } = useStore();
  const [snoozed, setSnoozed] = useState(true);

  useEffect(() => {
    setSnoozed(Number(localStorage.getItem(KEY) ?? 0) > Date.now());
  }, []);

  const days = new Set(data.habitEntries.map((e) => e.date)).size;
  const stale = !lastBackupAt || Date.now() - Date.parse(lastBackupAt) > 14 * DAY;
  if (snoozed || cloud !== 'off' || days < 5 || !stale) return null;

  return (
    <Card className="p-4 flex items-start gap-3">
      <HardDriveDownload aria-hidden className="size-5 text-ink-2 shrink-0 mt-0.5" />
      <div className="min-w-0 grow">
        <p className="text-[14px]">
          {days} days of progress live only on this device.
        </p>
        <Link href="/settings" className="text-[14px] font-medium underline underline-offset-2">
          Save a backup
        </Link>
      </div>
      <button
        type="button"
        aria-label="Remind me next week"
        onClick={() => {
          localStorage.setItem(KEY, String(Date.now() + 7 * DAY));
          setSnoozed(true);
        }}
        className="size-9 -mr-1.5 -mt-1.5 grid place-items-center rounded-full text-ink-3 hover:text-ink"
      >
        <X aria-hidden className="size-4" />
      </button>
    </Card>
  );
}
