import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

/**
 * A Supabase client for Server Components and Route Handlers.
 *
 * Server Components cannot write cookies, so `setAll` is a no-op there — token
 * refresh is handled by the middleware, which runs before every render and can
 * write. Swallowing the error here rather than letting it throw is the pattern
 * Supabase documents for this split.
 */
export async function createClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();

  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component: middleware already refreshed the session.
        }
      },
    },
  });
}

/**
 * The signed-in user, verified against the auth server.
 *
 * Always `getUser()`, never `getSession()`: the latter only decodes the cookie,
 * which the client controls, so it cannot be trusted for an authorization
 * decision.
 */
export async function getUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}
