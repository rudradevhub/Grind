'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getSupabase } from '@/lib/supabase/client';
import { authErrorMessage, fieldErrors, resetSchema } from '@/lib/auth/validation';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';

type Gate = 'checking' | 'ready' | 'expired';

export function ResetForm() {
  const router = useRouter();
  const [gate, setGate] = useState<Gate>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // The recovery link puts a short-lived session in place before landing here.
  // Without it there is nothing to update, so say so rather than failing on save.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = getSupabase();
        const { data } = await supabase.auth.getUser();
        if (!cancelled) setGate(data.user ? 'ready' : 'expired');
      } catch {
        if (!cancelled) setGate('expired');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    const parsed = resetSchema.safeParse({ password, confirm });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);

    try {
      const supabase = getSupabase();
      const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
      if (error) {
        setFormError(authErrorMessage(error));
        return;
      }
      // Sign out everywhere so a stolen session cannot outlive the reset.
      await supabase.auth.signOut();
      router.replace('/login?notice=reset');
    } catch (error) {
      setFormError(authErrorMessage(error as { message?: string }));
    } finally {
      setLoading(false);
    }
  }

  if (gate === 'checking') {
    return <div className="skeleton h-40 rounded-card" aria-label="Checking your reset link" />;
  }

  if (gate === 'expired') {
    return (
      <div>
        <p className="text-[15px] bg-danger-soft text-danger rounded-ctl px-3.5 py-3 leading-relaxed">
          This reset link has expired or has already been used.
        </p>
        <Link href="/forgot-password" className="block mt-4">
          <Button variant="primary" size="lg" block>
            Send a new link
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field label="New password" error={errors['password'] ?? null} hint="At least 8 characters.">
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            required
          />
        )}
      </Field>

      <Field label="Confirm password" error={errors['confirm'] ?? null}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            required
          />
        )}
      </Field>

      {formError ? (
        <p role="alert" className="text-[14px] bg-danger-soft text-danger rounded-ctl px-3.5 py-3">
          {formError}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="lg" block loading={loading}>
        Save password
      </Button>
    </form>
  );
}
