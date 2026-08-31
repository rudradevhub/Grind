import type { Metadata } from 'next';
import Link from 'next/link';
import { ForgotForm } from './ForgotForm';

export const metadata: Metadata = { title: 'Reset password' };

export default function ForgotPasswordPage() {
  return (
    <div>
      <h1 className="text-[28px] font-semibold tracking-tight">Reset your password</h1>
      <p className="text-[15px] text-ink-2 mt-1.5">
        We will email you a link to choose a new one.
      </p>

      <div className="mt-7">
        <ForgotForm />
      </div>

      <p className="text-[14px] text-ink-2 mt-6 text-center">
        <Link href="/login" className="text-ink font-medium underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
