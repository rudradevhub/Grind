/**
 * Backup files: the second copy of the data, under the user's control.
 *
 * A plain backup is the JSON export. A protected one is that JSON encrypted with
 * AES-GCM under a key derived from a password (PBKDF2-SHA256). There is no
 * recovery for a forgotten password — the app says so before making one.
 */

import { EMPTY_DATASET, SYNC_TABLES, type Dataset } from '@/lib/types';
import { TABLE_SPECS } from '@/lib/store/schema';
import { buildExport } from './export';

const ENCRYPTED_FORMAT = 'grind-encrypted';
const ITERATIONS = 600_000;

interface EncryptedFile {
  format: typeof ENCRYPTED_FORMAT;
  version: 1;
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

export class BackupError extends Error {
  override name = 'BackupError';
}
export class PasswordRequired extends BackupError {}

export async function createBackup(data: Dataset, password?: string): Promise<string> {
  const plain = JSON.stringify(buildExport(data));
  if (!password) return plain;

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITERATIONS);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  const file: EncryptedFile = {
    format: ENCRYPTED_FORMAT,
    version: 1,
    iterations: ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(cipher)),
  };
  return JSON.stringify(file);
}

/** Reads a backup file back into a dataset, rejecting anything malformed. */
export async function readBackup(text: string, password?: string): Promise<Dataset> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupError('That file is not a Grind backup.');
  }

  if (isRecord(parsed) && parsed['format'] === ENCRYPTED_FORMAT) {
    if (!password) throw new PasswordRequired('This backup is password protected.');
    parsed = JSON.parse(await decrypt(parsed as unknown as EncryptedFile, password));
  }

  if (!isRecord(parsed) || parsed['format'] !== 'grind-export' || !isRecord(parsed['data'])) {
    throw new BackupError('That file is not a Grind backup.');
  }
  return sanitize(parsed['data']);
}

/**
 * Keeps only known tables and rows with a usable id, so a hand-edited or damaged
 * file can never put the app into a state it cannot render.
 */
function sanitize(raw: Record<string, unknown>): Dataset {
  const out: Dataset = { ...EMPTY_DATASET };
  for (const table of SYNC_TABLES) {
    const key = TABLE_SPECS[table].key;
    const rows = Array.isArray(raw[key]) ? (raw[key] as unknown[]) : [];
    (out as unknown as Record<string, unknown>)[key] = rows.filter(
      (row) => isRecord(row) && typeof row['id'] === 'string',
    );
  }
  out.habits = out.habits.filter((h) => typeof h.name === 'string' && typeof h.kind === 'string');
  out.profile = isRecord(raw['profile']) ? (raw['profile'] as unknown as Dataset['profile']) : null;
  return out;
}

async function decrypt(file: EncryptedFile, password: string): Promise<string> {
  try {
    const iterations = Math.min(Number(file.iterations) || ITERATIONS, 5_000_000);
    const key = await deriveKey(password, fromBase64(file.salt), iterations);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(file.iv) },
      key,
      fromBase64(file.data),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new BackupError('Wrong password, or the file is damaged.');
  }
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
