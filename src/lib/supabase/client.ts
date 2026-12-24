'use client';

/**
 * The browser Supabase client.
 *
 * A single instance is shared across the app. Creating one per component would
 * open a new realtime websocket each time and lose the auth listener, so the
 * module-level singleton is load-bearing rather than an optimisation.
 *
 * The session is kept in cookies the page can read (via @supabase/ssr). They must
 * never be rewritten as httpOnly: this code would then see no session and send
 * every request anonymously.
 */

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from './config';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.');
  }
  if (!client) {
    client = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
      realtime: {
        // One event per change is plenty for a personal tracker; the default of
        // 10/sec would let a bulk import flood the client.
        params: { eventsPerSecond: 4 },
      },
    });
  }
  return client;
}

/** Null instead of throwing, for call sites that must tolerate a missing backend. */
export function tryGetSupabase(): SupabaseClient | null {
  return isSupabaseConfigured ? getSupabase() : null;
}
