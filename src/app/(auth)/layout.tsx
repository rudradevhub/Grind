import type { ReactNode } from 'react';
import Link from 'next/link';
import { Wordmark } from '@/components/brand/Logo';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="px-5 sm:px-8 h-16 flex items-center shrink-0">
        <Wordmark />
        <Link href="/" className="ml-auto text-[14px] text-ink-2 hover:text-ink">
          Back to the app
        </Link>
      </header>

      <main id="main" className="grow flex items-start sm:items-center justify-center px-5 pb-16 sm:pb-24">
        <div className="w-full max-w-[26rem]">{children}</div>
      </main>

      <footer className="px-5 sm:px-8 py-6 text-[12px] text-ink-3 text-center shrink-0">
        An account is only needed to copy your data to the cloud. Grind works without one.
      </footer>
    </div>
  );
}
