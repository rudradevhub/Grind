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
export const isSupabaseConfigured =
  SUPABASE_URL.length > 0 &&
  SUPABASE_ANON_KEY.length > 0 &&
  SUPABASE_URL.startsWith('http') &&
  !SUPABASE_URL.includes('your-project-ref');

export function assertConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Copy .env.example to .env.local and set ' +
        'NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }
}
