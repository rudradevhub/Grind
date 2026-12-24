'use client';

import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { useStore } from '@/lib/store/DataProvider';
import { PasswordRequired, readBackup } from '@/lib/domain/backup';

/**
 * Restoring a backup file, including a password-protected one. Returns a
 * function that opens the file picker, and the elements that must be rendered.
 */
export function useRestore(): { choose: () => void; busy: boolean; element: ReactNode } {
  const { restore } = useStore();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [locked, setLocked] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setLocked(null);
    setPassword('');
    setError(null);
  }

  async function load(text: string, secret?: string) {
    setError(null);
    setBusy(true);
    try {
      const added = restore(await readBackup(text, secret));
      close();
      toast.success(added > 0 ? `Restored ${added} items.` : 'Everything in that file is already here.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not read that file.';
      if (e instanceof PasswordRequired) setLocked(text);
      else if (secret) setError(message);
      else toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const element = (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a backup file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void file.text().then((text) => load(text));
        }}
      />
      <Sheet open={locked !== null} onClose={close} title="Enter the backup password">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (locked && password) void load(locked, password);
          }}
        >
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-label="Backup password"
            autoFocus
          />
          {error ? (
            <p role="alert" className="text-[13px] text-danger mt-2">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" size="lg" block className="mt-4" loading={busy}>
            Restore
          </Button>
        </form>
      </Sheet>
    </>
  );

  return { choose: () => fileRef.current?.click(), busy: busy && locked === null, element };
}
