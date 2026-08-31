/**
 * Minimal class-name joiner.
 *
 * `clsx` and `tailwind-merge` are two more dependencies for something this app
 * needs in a dozen places, so it is inlined. There is deliberately no conflict
 * resolution: components take a `className` that is appended last, and Tailwind's
 * own source order settles ties. Where a variant genuinely needs to be
 * overridable, the component exposes a prop instead of relying on class merging.
 */
export type ClassValue = string | number | false | null | undefined | ClassValue[];

export function cn(...values: ClassValue[]): string {
  const out: string[] = [];
  for (const value of values) {
    if (!value) continue;
    if (Array.isArray(value)) {
      const nested = cn(...value);
      if (nested) out.push(nested);
    } else {
      out.push(String(value));
    }
  }
  return out.join(' ');
}
