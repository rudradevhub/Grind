import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TasksScreen } from './TasksScreen';

export const metadata: Metadata = { title: 'Tasks' };

export default function TasksPage() {
  return (
    <Suspense fallback={null}>
      <TasksScreen />
    </Suspense>
  );
}
