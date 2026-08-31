import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TodayScreen } from './TodayScreen';

export const metadata: Metadata = { title: 'Today' };

export default function TodayPage() {
  return (
    <Suspense fallback={null}>
      <TodayScreen />
    </Suspense>
  );
}
