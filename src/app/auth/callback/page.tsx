'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/lib/supabase/config';

/**
 * Completes an email link (confirmation or password recovery).
 *
 * The exchange happens in the browser, so the session lands where the app can
 * read it. Creating the client is what consumes the `?code=` in the URL.
 */
export default function AuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    if (!isSupabaseConfigured) {
      router.replace('/');
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('next');
    // Relative paths only, so this can never redirect off-site.
    const next = raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
    if (params.get('error_description')) {
      router.replace('/login?notice=error');
      return;
    }
    void getSupabase()
      .auth.getSession()
      .then(({ data }) => {
        // No session means the link was opened in a different browser: the
        // email is confirmed, they just need to sign in here.
        router.replace((data.session ? next : '/login?notice=confirm') as never);
      });
  }, [router]);

  return (
    <div className="min-h-[100dvh] grid place-items-center text-[14px] text-ink-3" aria-busy>
      Signing you in…
    </div>
  );
}
