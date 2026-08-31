import { redirect } from 'next/navigation';
import { getUser } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { DataProvider } from '@/lib/store/DataProvider';

/**
 * Onboarding lives outside the main app shell deliberately: no sidebar, no tab
 * bar, no quick-add. There is exactly one thing to do on each screen, and
 * navigation would only offer ways to leave it half-finished.
 */
export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured) redirect('/setup');

  const user = await getUser();
  if (!user) redirect('/login');

  return (
    <DataProvider userId={user.id} email={user.email ?? null}>
      {children}
    </DataProvider>
  );
}
