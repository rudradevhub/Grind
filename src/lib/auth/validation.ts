import { z } from 'zod';

// Zod probes for `eval` to compile faster parsers; the Content Security Policy
// forbids it, so say so up front instead of logging a violation on every load.
z.config({ jitless: true });

/**
 * Client-side validation.
 *
 * This exists to give fast, friendly feedback — it is not a security control.
 * Supabase enforces its own password policy and email verification server-side,
 * and the database enforces every ownership rule regardless of what the form
 * allows through.
 */

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Enter your email address.')
  .email('That does not look like an email address.');

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Passwords are limited to 72 characters.');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});

export const registerSchema = z.object({
  displayName: z.string().trim().max(60, 'That name is a little long.').optional(),
  email: emailSchema,
  password: passwordSchema,
});

export const resetSchema = z
  .object({
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: 'The two passwords do not match.',
    path: ['confirm'],
  });

/** Turns a ZodError into `{ field: message }` for rendering next to inputs. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_');
    out[key] ??= issue.message;
  }
  return out;
}

/**
 * Rewrites Supabase auth errors into something a person can act on.
 *
 * Note the deliberate vagueness of the credentials message: distinguishing
 * "no such account" from "wrong password" would let anyone probe which email
 * addresses are registered.
 */
export function authErrorMessage(
  error: { message?: string; status?: number; code?: string } | null,
): string {
  const raw = (error?.message ?? '').toLowerCase();
  const code = error?.code ?? '';

  if (raw.includes('invalid login credentials')) {
    return 'That email and password do not match an account.';
  }
  if (raw.includes('email not confirmed')) {
    return 'Check your inbox and confirm your email address first.';
  }
  if (raw.includes('user already registered') || raw.includes('already been registered')) {
    return 'An account with that email already exists. Try signing in.';
  }
  if (raw.includes('password should be at least')) {
    return 'That password is too short. Use at least 8 characters.';
  }
  /*
   * The project's email quota, not this person's retry speed.
   *
   * Must be tested before the generic branch below: this error is also a 429 and
   * its message also contains "rate limit", so the generic branch would swallow
   * it and tell the user to wait a minute. The email quota resets hourly, so
   * that advice sends them into a retry loop that can never succeed.
   *
   * Deliberately NOT matched here: "For security purposes, you can only request
   * this after N seconds" is a genuine short cooldown, and the generic
   * wait-a-minute message is right for it.
   */
  if (code === 'over_email_send_rate_limit' || raw.includes('email rate limit')) {
    return 'Sign-up emails are temporarily rate limited. This resets after about an hour — please try again later.';
  }
  if (raw.includes('rate limit') || error?.status === 429) {
    return 'Too many attempts. Wait a minute and try again.';
  }
  if (raw.includes('failed to fetch') || raw.includes('network')) {
    return 'Could not reach the cloud server. You can keep using Grind without an account; your data is saved on this device.';
  }
  if (raw.includes('same password')) {
    return 'That is already your password. Choose a different one.';
  }
  return error?.message ?? 'Something went wrong. Please try again.';
}
