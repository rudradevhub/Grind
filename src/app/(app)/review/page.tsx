import type { Metadata } from 'next';
import { ReviewScreen } from './ReviewScreen';

export const metadata: Metadata = { title: 'Weekly review' };

export default function ReviewPage() {
  return <ReviewScreen />;
}
