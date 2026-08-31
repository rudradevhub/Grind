import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from '@/lib/supabase/config';

/**
 * Completes an email link — confirmation, magic link or password recovery.
 *
 * Supabase's PKCE flow sends the browser here with a `code`, which is exchanged
 * server-side for a session and written to httpOnly cookies. Doing the exchange
 * here rather than in a client component means the token never touches
 * JavaScript-readable storage.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const rawNext = searchParams.get('next');
  const errorDescription = searchParams.get('error_description');

  // Only relative paths — an absolute `next` would make this an open redirect.
  const next = rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';

  if (!isSupabaseConfigured) {
    return NextResponse.redirect(`${origin}/setup`);
  }

  if (errorDescription) {
    return NextResponse.redirect(
      `${origin}/login?notice=error&reason=${encodeURIComponent(errorDescription)}`,
    );
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const response = NextResponse.redirect(`${origin}${next}`);

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, {
            ...options,
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
          });
        }
      },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/login?notice=error`);
  }

  return response;
}
