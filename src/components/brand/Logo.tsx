import { cn } from '@/lib/cn';

/**
 * The mark: a progress ring caught three-quarters of the way round.
 *
 * It is the same shape as the dashboard's daily ring, so the icon on the home
 * screen and the first thing inside the app are visibly the same object.
 */
export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={cn('shrink-0', className)}
      role="img"
      aria-label="Grind"
    >
      <circle cx="16" cy="16" r="12" stroke="currentColor" strokeWidth="3.5" opacity="0.18" />
      <path
        d="M16 4a12 12 0 1 1-8.49 20.49"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold tracking-tight', className)}>
      <Logo size={22} />
      <span className="text-[17px]">Grind</span>
    </span>
  );
}
