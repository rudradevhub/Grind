import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';

export default function NotFound() {
  return (
    <div className="min-h-[100dvh] grid place-items-center px-6 text-center">
      <div className="max-w-[26rem]">
        <Logo size={34} className="mx-auto text-ink-3" />
        <h1 className="text-[24px] font-semibold tracking-tight mt-5">Page not found</h1>
        <p className="text-[15px] text-ink-2 mt-2 leading-relaxed">
          That link does not lead anywhere. It may have been renamed or removed.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center h-11 px-5 rounded-[12px] bg-accent text-accent-fg font-medium mt-6"
        >
          Back to today
        </Link>
      </div>
    </div>
  );
}
