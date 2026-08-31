/**
 * Environment configuration.
 *
 * `NEXT_PUBLIC_*` variables must be referenced as literal property accesses so
 * Next can inline them at build time — reading them through a dynamic key would
 * yield `undefined` in the browser bundle. That is why they are destructured
 * here explicitly rather than looped over.
 *
 * Only the anon key is ever exposed to the browser, and that is by design: it
 * grants nothing on its own, because every table is guarded by Row Level
 * Security. The service-role key is never imported by client code.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const SUPABASE_URL = url ?? '';
export const SUPABASE_ANON_KEY = anonKey ?? '';

/**
 * Whether the app has been given a backend yet. When false the UI renders a
 * setup screen explaining what to configure instead of throwing an opaque
 * network error on every page.
 */
/**
 * The checks are deliberately strict about *shape*, not just presence.
 *
 * A stub or half-pasted key that merely looks non-empty is the worst case: the
 * app believes it has a backend and every request fails with an opaque network
 * error, instead of showing the setup page that explains what to do. A real
 * Supabase anon key is a JWT — three dot-separated segments, several hundred
 * characters — so anything shorter is a placeholder, not a credential.
 */
/**
 * Supabase issues public keys in two formats, and both are valid:
 *
 *   * legacy  — a JWT with three dot-separated segments, several hundred chars
 *   * current — an opaque string prefixed `sb_publishable_`
 *
 * Older projects show the first, newer ones the second, so both are accepted.
 */
function isPlausiblePublicKey(key: string): boolean {
  if (key.startsWith('sb_publishable_')) return key.length > 'sb_publishable_'.length + 8;
  return key.split('.').length === 3 && key.length >= 100;
}

export const isSupabaseConfigured =
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('your-project-ref') &&
  isPlausiblePublicKey(SUPABASE_ANON_KEY);

export function assertConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Copy .env.example to .env.local and set ' +
        'NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }
}
