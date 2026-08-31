'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/client';
import { authErrorMessage, fieldErrors, loginSchema } from '@/lib/auth/validation';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const notice = params.get('notice');

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);

    try {
      const supabase = getSupabase();
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (error) {
        setFormError(authErrorMessage(error));
        return;
      }
      // Only allow relative redirects — an absolute `next` would be an open
      // redirect straight out of the sign-in form.
      const next = params.get('next');
      const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
      router.replace(target as never);
      router.refresh();
    } catch (error) {
      setFormError(authErrorMessage(error as { message?: string }));
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {notice === 'reset' ? (
        <p className="text-[14px] bg-success-soft text-success rounded-ctl px-3.5 py-3">
          Your password has been changed. Sign in with your new one.
        </p>
      ) : null}
      {notice === 'confirm' ? (
        <p className="text-[14px] bg-surface-2 text-ink-2 rounded-ctl px-3.5 py-3">
          Check your inbox to confirm your email, then sign in.
        </p>
      ) : null}

      <Field label="Email" error={errors['email'] ?? null}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            required
          />
        )}
      </Field>

      <Field label="Password" error={errors['password'] ?? null}>
        {({ id, describedBy, invalid }) => (
          <div className="relative">
            <Input
              id={id}
              type={reveal ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className="pr-11"
              required
            />
            <button
              type="button"
              onClick={() => setReveal((v) => !v)}
              aria-label={reveal ? 'Hide password' : 'Show password'}
              className="absolute right-1 top-1 size-9 grid place-items-center rounded-[8px] text-ink-3 hover:text-ink"
            >
              {reveal ? <EyeOff aria-hidden className="size-[18px]" /> : <Eye aria-hidden className="size-[18px]" />}
            </button>
          </div>
        )}
      </Field>

      {formError ? (
        <p role="alert" className="text-[14px] bg-danger-soft text-danger rounded-ctl px-3.5 py-3">
          {formError}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="lg" block loading={loading}>
        Sign in
      </Button>

      <div className="text-center">
        <Link href="/forgot-password" className="text-[14px] text-ink-2 hover:text-ink underline underline-offset-4">
          Forgot your password?
        </Link>
      </div>
    </form>
  );
}
