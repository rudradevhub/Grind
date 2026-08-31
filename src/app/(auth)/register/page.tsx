import type { Metadata } from 'next';
import Link from 'next/link';
import { RegisterForm } from './RegisterForm';

export const metadata: Metadata = { title: 'Create account' };

export default function RegisterPage() {
  return (
    <div>
      <h1 className="text-[28px] font-semibold tracking-tight">Build your system</h1>
      <p className="text-[15px] text-ink-2 mt-1.5">
        One account, all your devices. Takes about a minute to set up.
      </p>

      <div className="mt-7">
        <RegisterForm />
      </div>

      <p className="text-[14px] text-ink-2 mt-6 text-center">
        Already have an account?{' '}
        <Link href="/login" className="text-ink font-medium underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </div>
  );
}
