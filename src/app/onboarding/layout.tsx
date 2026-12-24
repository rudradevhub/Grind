import { DataProvider } from '@/lib/store/DataProvider';

/**
 * Onboarding lives outside the main app shell deliberately: no sidebar, no tab
 * bar, no quick-add. There is exactly one thing to do on each screen.
 */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return <DataProvider>{children}</DataProvider>;
}
