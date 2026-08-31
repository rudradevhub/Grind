'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Eye, EyeOff } from 'lucide-react';
import { getSupabase } from '@/lib/supabase/client';
import { authErrorMessage, fieldErrors, registerSchema } from '@/lib/auth/validation';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { cn } from '@/lib/cn';

export function RegisterForm() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reveal, setReveal] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    const parsed = registerSchema.safeParse({ displayName, email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);

    try {
      const supabase = getSupabase();
      const { data, error } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          // Stored on auth.users and read by the handle_new_user trigger to
          // seed the profile, so the greeting is right on the very first load.
          data: { display_name: parsed.data.displayName?.trim() || null },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        setFormError(authErrorMessage(error));
        return;
      }

      // With email confirmation switched on, signUp returns a user but no
      // session. Say so plainly rather than dropping them on a login screen
      // with no explanation.
      if (data.session) {
        router.replace('/onboarding');
        router.refresh();
      } else {
        setSentTo(parsed.data.email);
      }
    } catch (error) {
      setFormError(authErrorMessage(error as { message?: string }));
    } finally {
      setLoading(false);
    }
  }

  if (sentTo) {
    return (
      <div className="text-center">
        <div className="mx-auto size-12 rounded-full bg-success-soft text-success grid place-items-center">
          <Check aria-hidden className="size-6" />
        </div>
        <h2 className="text-[18px] font-semibold mt-4">Confirm your email</h2>
        <p className="text-[15px] text-ink-2 mt-2 leading-relaxed">
          We sent a link to <span className="text-ink font-medium">{sentTo}</span>. Open it to
          activate your account, then sign in.
        </p>
        <Button
          variant="secondary"
          size="lg"
          block
          className="mt-6"
          onClick={() => router.replace('/login?notice=confirm')}
        >
          Go to sign in
        </Button>
      </div>
    );
  }

  const strength = passwordStrength(password);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field label="Your name" hint="Used for the greeting. Optional." error={errors['displayName'] ?? null}>
        {({ id, describedBy }) => (
          <Input
            id={id}
            type="text"
            autoComplete="given-name"
            placeholder="Rudra"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            aria-describedby={describedBy}
          />
        )}
      </Field>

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

      <Field label="Password" error={errors['password'] ?? null} hint="At least 8 characters.">
        {({ id, describedBy, invalid }) => (
          <div className="relative">
            <Input
              id={id}
              type={reveal ? 'text' : 'password'}
              autoComplete="new-password"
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

      {password.length > 0 ? (
        <div className="flex items-center gap-2" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={cn(
                'h-1 flex-1 rounded-full transition-colors duration-[160ms]',
                i < strength.score ? 'bg-success' : 'bg-surface-3',
              )}
            />
          ))}
          <span className="text-[12px] text-ink-3 w-16 text-right">{strength.label}</span>
        </div>
      ) : null}

      {formError ? (
        <p role="alert" className="text-[14px] bg-danger-soft text-danger rounded-ctl px-3.5 py-3">
          {formError}
        </p>
      ) : null}

      <Button type="submit" variant="primary" size="lg" block loading={loading}>
        Create account
      </Button>
    </form>
  );
}

/**
 * A rough, encouraging strength meter. Length dominates because it genuinely
 * matters most; this is guidance, not a gate — the real minimum is enforced by
 * the schema and by Supabase.
 */
function passwordStrength(password: string): { score: number; label: string } {
  if (password.length === 0) return { score: 0, label: '' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || (/[a-z]/.test(password) && /[A-Z0-9]/.test(password))) {
    score += 1;
  }
  const labels = ['Weak', 'Weak', 'Good', 'Strong'];
  return { score, label: labels[score] ?? 'Weak' };
}
