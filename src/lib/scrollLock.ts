/**
 * A reference-counted body scroll lock.
 *
 * Several dialogs are mounted at once — every habit row carries its own value
 * sheet, plus quick-add, search and the More menu. When each of them wrote
 * `document.body.style.overflow` directly they fought each other: closing one
 * sheet released a lock another still held, and, worse, a sheet that unmounted
 * while open (or a render that threw between opening and cleanup) left the page
 * permanently unscrollable with no way back except a reload.
 *
 * Counting holders fixes both directions: the lock engages on the first claim
 * and lifts only on the last release. `releaseAll` is the escape hatch for the
 * cases where cleanup cannot be trusted to run — an error boundary, or a route
 * change that tore the tree down mid-transition.
 */

let holders = 0;
let previousOverflow: string | null = null;

function body(): HTMLElement | null {
  return typeof document === 'undefined' ? null : document.body;
}

export function lockScroll(): void {
  const el = body();
  if (!el) return;
  if (holders === 0) {
    previousOverflow = el.style.overflow;
    el.style.overflow = 'hidden';
  }
  holders += 1;
}

export function unlockScroll(): void {
  const el = body();
  if (!el) return;
  holders = Math.max(0, holders - 1);
  if (holders === 0) {
    el.style.overflow = previousOverflow ?? '';
    previousOverflow = null;
  }
}

/** Force-releases the lock regardless of how many holders think they hold it. */
export function releaseAllScrollLocks(): void {
  const el = body();
  holders = 0;
  previousOverflow = null;
  if (el) el.style.overflow = '';
}
