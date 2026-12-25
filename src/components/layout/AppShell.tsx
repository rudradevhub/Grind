'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CloudOff, Ellipsis, Plus, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/cn';
import { NAV, PRIMARY_NAV, SECONDARY_NAV, isActivePath } from '@/lib/nav';
import { useStore } from '@/lib/store/DataProvider';
import { useToast } from '@/components/ui/Toast';
import { Logo } from '@/components/brand/Logo';
import { Sheet } from '@/components/ui/Sheet';
import { QuickAdd } from '@/components/command/QuickAdd';
import { CommandPalette } from '@/components/command/CommandPalette';
import { ConflictSheet } from '@/components/system/ConflictSheet';
import { useReminders } from '@/components/system/useReminders';
import { useAutoBackup } from '@/components/system/useAutoBackup';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const store = useStore();
  const toast = useToast();
  const [moreOpen, setMoreOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Surface write failures the store could not resolve on its own.
  const { onWriteError } = store;
  useEffect(() => onWriteError((message) => toast.error(message)), [onWriteError, toast]);

  useReminders();
  useAutoBackup();

  // Send a brand-new account through onboarding before it sees an empty dashboard.
  const needsOnboarding = Boolean(store.data.profile && !store.data.profile.onboarded_at);
  useEffect(() => {
    if (needsOnboarding && pathname !== '/onboarding') router.replace('/onboarding');
  }, [needsOnboarding, pathname, router]);

  // Cmd/Ctrl-K opens the palette anywhere; the browser's own find shortcut is
  // left alone by only claiming K.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const moreActive = useMemo(
    () => SECONDARY_NAV.some((item) => isActivePath(item.href, pathname)),
    [pathname],
  );

  return (
    <div className="min-h-[100dvh] flex">
      <Sidebar pathname={pathname} onQuickAdd={() => setQuickAddOpen(true)} onSearch={() => setPaletteOpen(true)} />

      <div className="grow min-w-0 flex flex-col">
        <SyncBanner />

        <main
          id="main"
          className={cn(
            'grow min-w-0 w-full',
            // Room for the fixed tab bar and the iOS home indicator.
            'pb-[calc(var(--nav-h)+env(safe-area-inset-bottom,0px)+16px)] md:pb-10',
          )}
        >
          {children}
        </main>
      </div>

      {/* Mobile quick-add. Sits above the tab bar and within thumb reach. */}
      <button
        type="button"
        onClick={() => setQuickAddOpen(true)}
        aria-label="Quick add"
        className={cn(
          'md:hidden fixed right-4 z-40 size-14 rounded-full press',
          'bg-accent text-accent-fg shadow-[var(--shadow-pop)]',
          'grid place-items-center',
          'bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom,0px)+14px)]',
        )}
      >
        <Plus aria-hidden className="size-6" strokeWidth={2.4} />
      </button>

      <BottomNav pathname={pathname} moreActive={moreActive} onMore={() => setMoreOpen(true)} />

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <nav className="grid grid-cols-2 gap-2">
          {SECONDARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(item.href, pathname);
            return (
              <Link
                key={item.href}
                href={item.href as never}
                onClick={() => setMoreOpen(false)}
                className={cn(
                  'flex items-center gap-3 px-3.5 h-14 rounded-[14px] border press',
                  active ? 'bg-accent-soft border-line-strong' : 'bg-surface border-line',
                )}
              >
                <Icon aria-hidden className="size-[18px] text-ink-2" />
                <span className="text-[15px] font-medium">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </Sheet>

      <ConflictSheet />
      <QuickAdd open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}

function Sidebar({
  pathname,
  onQuickAdd,
  onSearch,
}: {
  pathname: string;
  onQuickAdd: () => void;
  onSearch: () => void;
}) {
  return (
    <aside className="hidden md:flex shrink-0 w-[240px] lg:w-[256px] border-r border-line bg-surface flex-col sticky top-0 h-[100dvh]">
      <div className="px-5 h-16 flex items-center shrink-0">
        <Link href="/" className="inline-flex items-center gap-2 font-semibold tracking-tight">
          <Logo size={22} />
          <span className="text-[17px]">Grind</span>
        </Link>
      </div>

      <div className="px-3 pb-3 space-y-2 shrink-0">
        <button
          type="button"
          onClick={onQuickAdd}
          className="w-full h-10 rounded-[12px] bg-accent text-accent-fg text-[14px] font-medium inline-flex items-center justify-center gap-2 press"
        >
          <Plus aria-hidden className="size-4" strokeWidth={2.4} />
          Quick add
        </button>
        <button
          type="button"
          onClick={onSearch}
          className="w-full h-9 rounded-[10px] bg-surface-2 text-ink-3 text-[13px] inline-flex items-center justify-between px-3 hover:text-ink-2 transition-colors"
        >
          <span>Search…</span>
          <kbd className="font-sans text-[11px] border border-line rounded-[5px] px-1.5 py-0.5 bg-surface">
            ⌘K
          </kbd>
        </button>
      </div>

      <nav className="px-3 grow overflow-y-auto no-scrollbar pb-4" aria-label="Main">
        <ul className="space-y-0.5">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(item.href, pathname);
            return (
              <li key={item.href}>
                <Link
                  href={item.href as never}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-3 h-10 px-3 rounded-[10px] text-[14px] transition-colors duration-[160ms]',
                    active
                      ? 'bg-accent-soft text-ink font-medium'
                      : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                  )}
                >
                  <Icon aria-hidden className="size-[18px] shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}

function BottomNav({
  pathname,
  moreActive,
  onMore,
}: {
  pathname: string;
  moreActive: boolean;
  onMore: () => void;
}) {
  return (
    <nav
      aria-label="Main"
      className={cn(
        'md:hidden fixed bottom-0 inset-x-0 z-40',
        'bg-surface/92 backdrop-blur-xl border-t border-line',
        'pb-safe',
      )}
    >
      <ul className="flex items-stretch" style={{ height: 'var(--nav-h)' }}>
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = isActivePath(item.href, pathname);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href as never}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'h-full flex flex-col items-center justify-center gap-1 transition-colors duration-[160ms]',
                  active ? 'text-ink' : 'text-ink-3',
                )}
              >
                <Icon aria-hidden className="size-[21px]" strokeWidth={active ? 2.3 : 1.9} />
                <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
              </Link>
            </li>
          );
        })}
        <li className="flex-1">
          <button
            type="button"
            onClick={onMore}
            aria-label="More"
            className={cn(
              'w-full h-full flex flex-col items-center justify-center gap-1 transition-colors',
              moreActive ? 'text-ink' : 'text-ink-3',
            )}
          >
            <Ellipsis aria-hidden className="size-[21px]" strokeWidth={moreActive ? 2.3 : 1.9} />
            <span className="text-[10px] font-medium tracking-tight">More</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

/**
 * A quiet strip that only appears when cloud backup needs attention. Without an
 * account there is nothing to sync, so it never appears at all.
 */
function SyncBanner() {
  const { cloud, sync, pending, refresh, online } = useStore();
  if (cloud === 'off') return null;

  const offline = !online || sync === 'offline';
  const signedOut = cloud === 'signed_out' && pending > 0;
  if (!offline && sync !== 'error' && !signedOut) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-2 text-[13px] shrink-0 bg-surface-2 text-ink-2"
    >
      <CloudOff aria-hidden className="size-4 shrink-0" />
      <span>
        {offline
          ? 'Offline. Everything is saved on this device.'
          : signedOut
            ? 'Signed out. Changes are saved on this device.'
            : 'Saved on this device. Cloud backup is not reachable.'}
      </span>
      {signedOut ? (
        <Link href="/login" className="font-medium underline underline-offset-2">
          Sign in
        </Link>
      ) : !offline ? (
        <button
          type="button"
          onClick={() => void refresh()}
          className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
        >
          <RefreshCw aria-hidden className="size-3.5" />
          Retry
        </button>
      ) : null}
    </div>
  );
}
