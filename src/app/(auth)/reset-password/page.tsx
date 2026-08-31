import type { Metadata } from 'next';
import { ResetForm } from './ResetForm';

export const metadata: Metadata = { title: 'Choose a new password' };

export default function ResetPasswordPage() {
  return (
    <div>
      <h1 className="text-[28px] font-semibold tracking-tight">Choose a new password</h1>
      <p className="text-[15px] text-ink-2 mt-1.5">
        You will be signed in on this device once it is saved.
      </p>
      <div className="mt-7">
        <ResetForm />
      </div>
    </div>
  );
}
