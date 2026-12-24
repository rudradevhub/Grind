'use client';

import { useState } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { useStore } from '@/lib/store/DataProvider';
import { createBackup } from '@/lib/domain/backup';
import { downloadFile, exportFilename } from '@/lib/domain/export';

/**
 * A different account signed in on a device that already holds data. Mixing two
 * people's journals silently would be unforgivable, so this is always asked.
 */
export function ConflictSheet() {
  const { conflict, resolveConflict, signOut, data } = useStore();
  const [busy, setBusy] = useState(false);

  async function run(choice: 'merge' | 'replace') {
    setBusy(true);
    try {
      if (choice === 'replace') {
        downloadFile(exportFilename('json', 'grind-before-switch'), await createBackup(data), 'application/json');
      }
      await resolveConflict(choice);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={conflict !== null} onClose={() => void signOut()} title="This device already has data">
      <p className="text-[14px] text-ink-2 leading-relaxed">
        The data here was saved under a different account than {conflict?.email ?? 'this one'}. What should
        happen?
      </p>
      <div className="mt-4 space-y-2">
        <Button variant="primary" size="lg" block loading={busy} onClick={() => void run('merge')}>
          Add it to this account
        </Button>
        <Button variant="secondary" size="lg" block disabled={busy} onClick={() => void run('replace')}>
          Use the account&apos;s data instead
        </Button>
        <Button variant="ghost" size="md" block disabled={busy} onClick={() => void signOut()}>
          Cancel and sign out
        </Button>
      </div>
      <p className="text-[12.5px] text-ink-3 mt-3">
        Choosing the account&apos;s data downloads a backup of this device first.
      </p>
    </Sheet>
  );
}
