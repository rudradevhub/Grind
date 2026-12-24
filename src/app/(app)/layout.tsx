import { DataProvider } from '@/lib/store/DataProvider';
import { AppShell } from '@/components/layout/AppShell';

/**
 * The app shell. Deliberately has no server-side sign-in check: the data lives
 * on the device, so every screen is a static page that opens offline and works
 * with no account at all. Cloud data is protected by Row Level Security, not by
 * which pages render.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <DataProvider>
      <AppShell>{children}</AppShell>
    </DataProvider>
  );
}
