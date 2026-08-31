import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Wordmark } from '@/components/brand/Logo';
import { isSupabaseConfigured } from '@/lib/supabase/config';

export const metadata: Metadata = { title: 'Setup required' };

const STEPS: { title: string; body: string; code?: string }[] = [
  {
    title: 'Create a Supabase project',
    body: 'Go to supabase.com, create a free project, and wait for it to finish provisioning.',
  },
  {
    title: 'Run the migrations',
    body: 'In the Supabase dashboard open the SQL Editor and run these two files, in order. The second one is the entire authorization layer — the app is not safe to use without it.',
    code: 'supabase/migrations/0001_schema.sql\nsupabase/migrations/0002_rls.sql',
  },
  {
    title: 'Add your keys',
    body: 'Copy .env.example to .env.local and paste in the Project URL and the anon public key from Project Settings → API.',
    code: 'NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGci...',
  },
  {
    title: 'Restart the dev server',
    body: 'Environment variables are read at build time, so the server has to be restarted to pick them up.',
    code: 'npm run dev',
  },
];

export default function SetupPage() {
  // If the keys arrive later, this page has no reason to exist.
  if (isSupabaseConfigured) redirect('/');

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <header className="px-5 sm:px-8 h-16 flex items-center shrink-0">
        <Wordmark />
      </header>

      <main id="main" className="grow px-5 sm:px-8 pb-20">
        <div className="max-w-[38rem] mx-auto">
          <h1 className="text-[28px] font-semibold tracking-tight">Connect a database</h1>
          <p className="text-[15px] text-ink-2 mt-2 leading-relaxed">
            Grind stores everything in your own Supabase project, so nothing runs until it has one.
            Four steps, about five minutes.
          </p>

          <ol className="mt-8 space-y-6">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-4">
                <span
                  aria-hidden
                  className="shrink-0 size-7 rounded-full bg-accent text-accent-fg grid place-items-center text-[13px] font-semibold tnum"
                >
                  {i + 1}
                </span>
                <div className="min-w-0 pt-0.5">
                  <h2 className="text-[15px] font-semibold">{step.title}</h2>
                  <p className="text-[14px] text-ink-2 mt-1 leading-relaxed">{step.body}</p>
                  {step.code ? (
                    <pre className="mt-2.5 bg-surface-2 border border-line rounded-ctl px-3.5 py-3 text-[13px] font-mono overflow-x-auto whitespace-pre">
                      {step.code}
                    </pre>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>

          <p className="text-[13px] text-ink-3 mt-10 leading-relaxed">
            The anon key is safe to expose in the browser — it grants nothing on its own, because
            every table is protected by Row Level Security. Never put the service-role key in
            <code className="font-mono"> .env.local</code>.
          </p>
        </div>
      </main>
    </div>
  );
}
