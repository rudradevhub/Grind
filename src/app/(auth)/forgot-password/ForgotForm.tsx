'use client';

import { useState } from 'react';
import { Mail } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/client';
import { authErrorMessage, emailSchema } from '@/lib/auth/validation';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';

export function ForgotForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid email.');
      return;
    }

    setLoading(true);
    try {
      const supabase = getSupabase();
      const { error: sendError } = await supabase.auth.resetPasswordForEmail(parsed.data, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
      // Deliberately show success even on failure: telling the visitor that an
      // address is not registered would turn this form into an account probe.
      if (sendError && sendError.status === 429) {
        setError(authErrorMessage(sendError));
        return;
      }
      setSent(true);
    } catch {
      setError('Could not reach the server. Check your connection.');
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="text-center">
        <div className="mx-auto size-12 rounded-full bg-surface-2 text-ink-2 grid place-items-center">
          <Mail aria-hidden className="size-6" />
        </div>
        <h2 className="text-[18px] font-semibold mt-4">Check your inbox</h2>
        <p className="text-[15px] text-ink-2 mt-2 leading-relaxed">
          If an account exists for <span className="text-ink font-medium">{email}</span>, a reset
          link is on its way. It expires in an hour.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field label="Email" error={error}>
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

      <Button type="submit" variant="primary" size="lg" block loading={loading}>
        Send reset link
      </Button>
    </form>
  );
}
