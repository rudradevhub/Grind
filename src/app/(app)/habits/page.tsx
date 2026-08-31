import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HabitsScreen } from './HabitsScreen';

export const metadata: Metadata = { title: 'Habits' };

export default function HabitsPage() {
  return (
    <Suspense fallback={null}>
      <HabitsScreen />
    </Suspense>
  );
}
