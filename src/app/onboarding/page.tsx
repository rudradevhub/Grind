import type { Metadata } from 'next';
import { OnboardingWizard } from './OnboardingWizard';

export const metadata: Metadata = { title: 'Set up' };

export default function OnboardingPage() {
  return <OnboardingWizard />;
}
