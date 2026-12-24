import { NextResponse, type NextRequest } from 'next/server';

/**
 * Repairs sessions saved by earlier builds.
 *
 * Those builds re-wrote the Supabase auth cookies as httpOnly, which the page
 * cannot read, so every request went out unauthenticated. Only a server can
 * change an httpOnly cookie, so this re-issues the caller's own auth cookies as
 * script-readable. Values are unchanged; nothing about anyone else is touched.
 */
export function POST(request: NextRequest) {
  const cookies = request.cookies.getAll().filter((c) => /^sb-.+-auth-token/.test(c.name));
  const response = NextResponse.json({ healed: cookies.length });
  for (const { name, value } of cookies) {
    response.cookies.set(name, value, {
      path: '/',
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      httpOnly: false,
      maxAge: 400 * 24 * 60 * 60,
    });
  }
  return response;
}
