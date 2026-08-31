import type { Metadata } from 'next';
import { FocusScreen } from './FocusScreen';

export const metadata: Metadata = { title: 'Focus' };

export default function FocusPage() {
  return <FocusScreen />;
}
