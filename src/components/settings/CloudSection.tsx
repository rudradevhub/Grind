'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useStore } from '@/lib/store/DataProvider';
import { ago } from './DataSection';

/** The optional second copy: an account that mirrors this device. */
export function CloudSection({
  onChangeEmail,
  onChangePassword,
}: {
  onChangeEmail: () => void;
  onChangePassword: () => void;
}) {
  const { cloud, configured, email, pending, failed, sync, syncError, lastSyncedAt, refresh, retryFailed, signOut } =
    useStore();
  const [signingOut, setSigningOut] = useState(false);

  const linkButton = (label: string) => (
    <Link
      href="/login"
      className="inline-flex items-center justify-center h-11 px-4 rounded-[12px] border border-line bg-surface font-medium text-[15px] press"
    >
      {label}
    </Link>
  );

  return (
    <section className="mb-6">
      <h2 className="text-[14px] font-semibold text-ink-2 mb-2.5">
        Cloud backup <span className="font-normal normal-case tracking-normal">· optional</span>
      </h2>
      <Card className="p-4 sm:p-5 space-y-3">
        {!configured ? (
          <p className="text-[14px] text-ink-2 leading-relaxed">
            This copy of Grind has no cloud server set up. Your data stays on this device — use a backup file to
            keep a second copy.
          </p>
        ) : cloud === 'off' ? (
          <>
            <p className="text-[14px] text-ink-2 leading-relaxed">
              Copy your data to an account, and use it on your laptop too. The app works the same without one.
            </p>
            {linkButton('Set up cloud backup')}
          </>
        ) : (
          <>
            <div className="flex items-start gap-3">
              {cloud === 'on' && sync !== 'error' ? (
                <Cloud aria-hidden className="size-5 text-success shrink-0 mt-0.5" />
              ) : (
                <CloudOff aria-hidden className="size-5 text-ink-3 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-[15px] truncate">{email ?? 'Your account'}</p>
                <p className="text-[13px] text-ink-2 mt-0.5 leading-relaxed">
                  {cloud === 'signed_out'
                    ? 'Signed out. Changes are kept here and upload when you sign in.'
                    : pending > 0
                      ? `${pending} change${pending === 1 ? '' : 's'} waiting to upload.`
                      : `Up to date · last synced ${ago(lastSyncedAt)}.`}
                </p>
                {syncError ? <p className="text-[12.5px] text-danger mt-1 break-words">{syncError}</p> : null}
              </div>
            </div>

            {failed.length > 0 ? (
              <div className="rounded-[12px] bg-danger-soft p-3.5">
                <p className="text-[14px] font-medium text-danger">
                  {failed.length} change{failed.length === 1 ? '' : 's'} the server refused
                </p>
                <p className="text-[12.5px] text-ink-2 mt-1">They are still on this device.</p>
                <ul className="mt-2 space-y-1 text-[12px] text-ink-3 font-mono break-words">
                  {[...new Set(failed.map((f) => f.message))].slice(0, 3).map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
                <Button variant="secondary" size="sm" className="mt-2.5" onClick={retryFailed}>
                  Try again
                </Button>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-1">
              {cloud === 'on' ? (
                <>
                  <Button variant="secondary" size="sm" onClick={() => void refresh()}>
                    <RefreshCw aria-hidden className={sync === 'syncing' ? 'size-4 animate-spin' : 'size-4'} />
                    Sync now
                  </Button>
                  <Button variant="ghost" size="sm" onClick={onChangeEmail}>
                    Change email
                  </Button>
                  <Button variant="ghost" size="sm" onClick={onChangePassword}>
                    Change password
                  </Button>
                  <div className="grow" />
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={signingOut}
                    onClick={() => {
                      setSigningOut(true);
                      void signOut().finally(() => setSigningOut(false));
                    }}
                  >
                    <LogOut aria-hidden className="size-4" />
                    Sign out
                  </Button>
                </>
              ) : (
                linkButton('Sign in')
              )}
            </div>
          </>
        )}
      </Card>
    </section>
  );
}
