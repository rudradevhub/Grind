'use client';

import { useEffect, useRef } from 'react';
import { useStore } from '@/lib/store/DataProvider';
import { writeBackup } from '@/lib/store/autobackup';

/** Keeps the chosen backup file current while the app is open. */
export function useAutoBackup() {
  const { data, markBackedUp } = useStore();
  // Another tab's save reloads identical data; writing it again would loop.
  const written = useRef('');

  useEffect(() => {
    const save = async () => {
      const contents = JSON.stringify(data);
      if (contents === written.current) return;
      if (!(await writeBackup(data))) return;
      written.current = contents;
      markBackedUp();
    };
    const timer = setTimeout(() => void save(), 2000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') void save();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [data, markBackedUp]);
}
