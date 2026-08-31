import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <div>
      <h1 className="text-[28px] font-semibold tracking-tight">Welcome back</h1>
      <p className="text-[15px] text-ink-2 mt-1.5">Pick up where you left off.</p>

      <div className="mt-7">
        <Suspense fallback={<div className="h-64" />}>
          <LoginForm />
        </Suspense>
      </div>

      <p className="text-[14px] text-ink-2 mt-6 text-center">
        New here?{' '}
        <Link href="/register" className="text-ink font-medium underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </div>
  );
}
