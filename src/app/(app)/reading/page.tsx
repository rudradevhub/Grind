import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReadingScreen } from './ReadingScreen';

export const metadata: Metadata = { title: 'Reading' };

export default function ReadingPage() {
  return (
    <Suspense fallback={null}>
      <ReadingScreen />
    </Suspense>
  );
}
