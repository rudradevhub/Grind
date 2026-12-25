/**
 * A backup file that keeps itself up to date. The user picks it once and Grind
 * rewrites it after changes, so a copy survives outside browser storage.
 *
 * Needs the File System Access API, which in practice means desktop Chrome and
 * Edge. The file is not encrypted.
 */

import { createBackup } from '@/lib/domain/backup';
import type { Dataset } from '@/lib/types';
import { idb } from './device';
import { hasUserContent } from './sync';

const KEY = 'backup-file';

interface Access {
  mode: 'readwrite';
}
type BackupHandle = FileSystemFileHandle & {
  queryPermission(access: Access): Promise<PermissionState>;
  requestPermission(access: Access): Promise<PermissionState>;
};
type Picker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<BackupHandle>;

export type AutoBackupStatus =
  | { state: 'unsupported' }
  | { state: 'off' }
  | { state: 'on' | 'paused' | 'error'; name: string };

let failed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export function onAutoBackupChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const picker = (): Picker | undefined =>
  typeof window === 'undefined' ? undefined : (window as { showSaveFilePicker?: Picker }).showSaveFilePicker;

async function savedHandle(): Promise<BackupHandle | null> {
  try {
    return ((await idb('readonly', (s) => s.get(KEY))) as BackupHandle | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function autoBackupStatus(): Promise<AutoBackupStatus> {
  if (!picker()) return { state: 'unsupported' };
  const handle = await savedHandle();
  if (!handle) return { state: 'off' };
  if (failed) return { state: 'error', name: handle.name };
  const granted = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
  return { state: granted ? 'on' : 'paused', name: handle.name };
}

/** Writes the current data to the chosen file, if there is one and it is allowed. */
export async function writeBackup(data: Dataset): Promise<boolean> {
  // Never replace a good file with an empty one.
  if (!hasUserContent(data)) return false;
  const handle = await savedHandle();
  if (!handle) return false;
  try {
    if ((await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
      notify();
      return false;
    }
    const contents = await createBackup(data);
    // The browser writes to a temporary file and swaps it in on close.
    const file = await handle.createWritable();
    await file.write(contents);
    await file.close();
    failed = false;
    notify();
    return true;
  } catch {
    failed = true;
    notify();
    return false;
  }
}

/**
 * Asks for a file, then writes to it. Picking an existing file empties it, so
 * this is refused while there is nothing to put there.
 */
export async function chooseBackupFile(data: Dataset): Promise<boolean> {
  const pick = picker();
  if (!pick || !hasUserContent(data)) return false;
  let handle: BackupHandle;
  try {
    handle = await pick({
      suggestedName: 'grind-auto-backup.json',
      types: [{ description: 'Grind backup', accept: { 'application/json': ['.json'] } }],
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return false;
    throw error;
  }
  await idb('readwrite', (s) => s.put(handle, KEY));
  failed = false;
  return writeBackup(data);
}

/** Must be called from a tap: the browser only asks for permission then. */
export async function resumeAutoBackup(data: Dataset): Promise<boolean> {
  const handle = await savedHandle();
  if (!handle || (await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') return false;
  return writeBackup(data);
}

export async function stopAutoBackup(): Promise<void> {
  await idb('readwrite', (s) => s.delete(KEY));
  failed = false;
  notify();
}
