import { redirect } from 'next/navigation';
import { getUser } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { DataProvider } from '@/lib/store/DataProvider';
import { AppShell } from '@/components/layout/AppShell';

/**
 * The authenticated shell.
 *
 * The user is resolved on the server so a signed-out visitor never sees a frame
 * of the dashboard. The middleware already redirects them, and this check is the
 * belt to that braces — both are conveniences on top of Row Level Security,
 * which is what actually keeps the data private.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured) redirect('/setup');

  const user = await getUser();
  if (!user) redirect('/login');

  return (
    <DataProvider userId={user.id} email={user.email ?? null}>
      <AppShell>{children}</AppShell>
    </DataProvider>
  );
}
