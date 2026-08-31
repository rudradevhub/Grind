/**
 * Verifies a Supabase project is correctly set up for Grind.
 *
 * Run with: npm run check
 *
 * This talks to the REST API using only the anon key — exactly what the browser
 * gets — and answers three questions that are otherwise easy to get wrong:
 *
 *   1. Did migration 0001 run?  (do the tables and the RPC exist?)
 *   2. Did migration 0002 run?  (is anonymous access actually blocked?)
 *   3. Is the app pointed at that project? (are the env vars real?)
 *
 * Question 2 is the one worth care. Every table is empty on a fresh project, so
 * "SELECT returned no rows" proves nothing — an unprotected table looks
 * identical to a protected one. The discriminator is an INSERT probe: if
 * authorization is working the request is refused outright, whereas if RLS were
 * missing the insert would get far enough to fail on the foreign key instead.
 * The two produce different error codes, so they can be told apart.
 *
 * Nothing here writes any data. The insert probe is designed to be rejected,
 * and uses a random user id that cannot exist.
 */

import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const TABLES = [
  'profiles', 'habits', 'habit_entries', 'water_entries', 'task_categories',
  'tasks', 'goals', 'goal_links', 'journal_entries', 'gratitude_entries',
  'focus_sessions', 'books', 'reading_sessions', 'reminders',
];

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------
const C = {
  reset: '\x1b[0m', dim: '\x1b[2m', bold: '\x1b[1m',
  green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', cyan: '\x1b[36m',
};
const pass = (m, d = '') => console.log(`  ${C.green}PASS${C.reset}  ${m}${d ? ` ${C.dim}${d}${C.reset}` : ''}`);
const fail = (m, d = '') => console.log(`  ${C.red}FAIL${C.reset}  ${m}${d ? `\n        ${C.dim}${d}${C.reset}` : ''}`);
const warn = (m, d = '') => console.log(`  ${C.yellow}WARN${C.reset}  ${m}${d ? `\n        ${C.dim}${d}${C.reset}` : ''}`);
const head = (m) => console.log(`\n${C.bold}${m}${C.reset}`);

let failures = 0;
let warnings = 0;
const bad = (m, d) => { failures++; fail(m, d); };
const soft = (m, d) => { warnings++; warn(m, d); };

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------
function readEnvFile(name) {
  const path = join(ROOT, name);
  if (!existsSync(path)) return {};
  const out = {};
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    // Strip optional surrounding quotes, which people paste in by habit.
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = { ...readEnvFile('.env.local'), ...readEnvFile('.env') };
const URL_ = env['NEXT_PUBLIC_SUPABASE_URL'] ?? '';
const KEY = env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] ?? '';

console.log(`${C.bold}${C.cyan}Grind — Supabase setup check${C.reset}`);

head('1. Environment');

if (!URL_ || URL_.includes('your-project-ref')) {
  bad(
    'NEXT_PUBLIC_SUPABASE_URL is not set',
    'Open .env.local and paste your Project URL from Supabase > Project Settings > API.',
  );
} else if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in|net)$/i.test(URL_)) {
  soft('URL does not look like a standard Supabase project URL', `Got: ${URL_}`);
} else {
  pass('Project URL looks valid', URL_);
}

// Supabase issues public keys in two formats depending on project age: a legacy
// JWT, or a newer opaque `sb_publishable_` string. Both are valid here.
if (!KEY || KEY === 'your-anon-public-key') {
  bad(
    'NEXT_PUBLIC_SUPABASE_ANON_KEY is not set',
    'Paste the public key from Project Settings > API. It is labelled either ' +
    '"anon public" or "Publishable key" — NOT "service_role" / "Secret key".',
  );
} else if (KEY.startsWith('sb_secret_')) {
  bad(
    'That is the SECRET key, not the publishable one',
    'Secret keys bypass Row Level Security and must never reach the browser. ' +
    'Use the "Publishable key", and rotate the secret one in the dashboard.',
  );
} else if (KEY.startsWith('sb_publishable_')) {
  pass('Publishable key looks valid', 'new-style key');
} else if (KEY.split('.').length !== 3 || KEY.length < 100) {
  bad(
    'Public key looks malformed',
    `Expected either an "sb_publishable_…" key or a JWT with 3 dot-separated parts and 100+ chars. ` +
    `Got ${KEY.split('.').length} part(s), ${KEY.length} chars — it was probably truncated on paste.`,
  );
} else {
  // The role is base64-encoded in the JWT payload; decoding it locally catches
  // the dangerous mistake of pasting the service_role key into a public var.
  let role = null;
  try {
    role = JSON.parse(Buffer.from(KEY.split('.')[1], 'base64url').toString()).role ?? null;
  } catch { /* not fatal — the live probe below is the real test */ }

  if (role === 'service_role') {
    bad(
      'That is the SERVICE ROLE key, not the anon key',
      'The service_role key bypasses Row Level Security and must never be exposed to the browser. ' +
      'Replace it with the "anon public" key, and rotate the leaked one in the Supabase dashboard.',
    );
  } else if (role && role !== 'anon') {
    soft(`Public key carries an unexpected role: "${role}"`);
  } else {
    pass('Anon key looks valid', role ? `role: ${role}` : 'legacy JWT');
  }
}

if ((env['SUPABASE_SERVICE_ROLE_KEY'] ?? '') !== '') {
  soft(
    'SUPABASE_SERVICE_ROLE_KEY is set in .env.local',
    'Fine for running the isolation tests locally. Never add it to Vercel or any deployment.',
  );
}

if (failures > 0) {
  console.log(`\n${C.red}Cannot continue until the environment is set.${C.reset}\n`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Live probes
// ---------------------------------------------------------------------------
/**
 * Only legacy anon keys double as a bearer token — they are JWTs the database
 * can verify. A newer `sb_publishable_` key is opaque, so sending it as a
 * bearer token asks PostgREST to parse a non-JWT as one.
 */
const isJwtKey = !KEY.startsWith('sb_publishable_');
const headers = {
  apikey: KEY,
  ...(isJwtKey ? { Authorization: `Bearer ${KEY}` } : {}),
  'Content-Type': 'application/json',
};

/**
 * Classifies a PostgREST response for an anonymous caller.
 *
 * The distinction that matters, and that this script originally got wrong:
 *
 *   42501    Postgres "insufficient privilege". Reaching this means the key was
 *            accepted, a connection was opened as `anon`, and the table was
 *            resolved by name — so the table EXISTS and anon is correctly
 *            locked out. It is a success, not a failure.
 *   PGRST205 The table could not be found. Migration 0001 has not run.
 *   Invalid API key  The key itself is wrong. This is the only genuine key error.
 *   200      Anonymous read succeeded — authorization is NOT in force.
 */
function classify({ status, body }) {
  const code = body && typeof body === 'object' && !Array.isArray(body) ? body.code : null;
  const message = body && typeof body === 'object' && !Array.isArray(body) ? (body.message ?? '') : '';

  if (/invalid api key/i.test(message)) return 'BAD_KEY';
  if (/no api key found/i.test(message)) return 'NO_KEY';
  if (code === 'PGRST205' || code === '42P01' || status === 404) return 'MISSING_TABLE';
  if (code === '42501') return 'EXISTS_LOCKED';
  if (status >= 200 && status < 300) return 'READABLE';
  return 'UNKNOWN';
}

async function request(path, init = {}) {
  const res = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...headers, ...init.headers } });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, body };
}

head('2. Connection');

// Probed against a real table rather than the `/rest/v1/` root: the root
// endpoint needs schema privileges that 0002 deliberately revokes from anon, so
// it answers 401 even on a perfectly healthy project.
let firstProbe;
try {
  firstProbe = await request('habits?select=id&limit=1');
} catch (error) {
  bad('Could not reach the project', `${error.message} — check the URL and your connection.`);
  console.log(`\n${C.red}Aborting.${C.reset}\n`);
  process.exit(1);
}

switch (classify(firstProbe)) {
  case 'BAD_KEY':
    bad(
      'The project rejected this key',
      'Supabase replied "Invalid API key". Re-copy the public key from ' +
      'Project Settings > API, and confirm it belongs to this same project.',
    );
    break;
  case 'NO_KEY':
    bad('The key was not sent', 'NEXT_PUBLIC_SUPABASE_ANON_KEY appears to be empty.');
    break;
  default:
    // Anything else means the key authenticated successfully.
    pass('Key accepted by the project', 'authenticated as the anon role');
}

if (failures > 0) {
  console.log(`\n${C.red}Aborting — the key must work before anything else can be checked.${C.reset}\n`);
  process.exit(1);
}

// Auth is a separate service from PostgREST, and it is what sign-up uses.
try {
  const res = await fetch(`${URL_}/auth/v1/settings`, { headers: { apikey: KEY } });
  if (res.ok) pass('Auth service is reachable', 'sign-up and sign-in available');
  else soft('Auth service responded unexpectedly', `HTTP ${res.status}`);
} catch (error) {
  soft('Could not reach the auth service', error.message);
}

head('3. Schema — did migration 0001 run?');

const missing = [];
const readable = [];
const unknown = [];

for (const table of TABLES) {
  const result = await request(`${table}?select=*&limit=1`);
  switch (classify(result)) {
    case 'MISSING_TABLE': missing.push(table); break;
    case 'EXISTS_LOCKED': break;               // exists, anon has no privileges
    case 'READABLE': readable.push(table); break; // exists, but anon can read it
    default: unknown.push(`${table} (HTTP ${result.status})`);
  }
}

if (missing.length === 0) {
  pass(`All ${TABLES.length} tables exist`, 'confirmed by name resolution, not by a bare 401');
} else {
  bad(
    `${missing.length} table(s) missing: ${missing.join(', ')}`,
    'Run supabase/migrations/0001_schema.sql in the Supabase SQL Editor.',
  );
}
if (unknown.length > 0) soft('Unclassified responses', unknown.join(', '));

{
  const { status, body } = await request('rpc/delete_own_account', { method: 'POST', body: '{}' });
  const code = body && typeof body === 'object' ? body.code : null;
  if (status === 404 || code === 'PGRST202') {
    bad('delete_own_account() is missing', 'Re-run supabase/migrations/0001_schema.sql.');
  } else {
    pass('delete_own_account() exists', `rejected anonymous caller with HTTP ${status}`);
  }
}

head('4. Authorization — did migration 0002 run?');

{
  // The discriminator described at the top of this file.
  const probeId = '00000000-0000-4000-8000-0000000000ff';
  const { status, body } = await request('habits', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ id: probeId, user_id: probeId, name: 'rls probe', kind: 'binary' }),
  });
  const code = body && typeof body === 'object' ? body.code : null;

  if (status === 401 || status === 403 || code === '42501') {
    pass('Anonymous writes are refused', `HTTP ${status}${code ? ` (${code})` : ''}`);
  } else if (code === '23503') {
    // It reached the foreign key check, meaning nothing stopped it first.
    bad(
      'Anonymous write was NOT blocked by authorization',
      'The insert got as far as the foreign-key check, so RLS/grants are not in force. ' +
      'Run supabase/migrations/0002_rls.sql in the SQL Editor.',
    );
  } else if (status >= 200 && status < 300) {
    bad(
      'CRITICAL: an anonymous insert SUCCEEDED',
      'Your database is writable by anyone with the public key. Run supabase/migrations/0002_rls.sql immediately.',
    );
  } else {
    soft('Write probe gave an unexpected result', `HTTP ${status} ${JSON.stringify(body).slice(0, 200)}`);
  }
}

if (readable.length > 0) {
  // An empty table read by anon returns [] and looks harmless, so this reports
  // the table names rather than the row count: the exposure is the access
  // itself, which becomes a leak the moment real data exists.
  bad(
    `${readable.length} table(s) are readable anonymously: ${readable.join(', ')}`,
    'Anyone with the public key could read these once they contain data. ' +
    'Run supabase/migrations/0002_rls.sql in the SQL Editor.',
  );
} else {
  pass('Anonymous reads are refused on every table', 'privileges revoked from the anon role');
}

// ---------------------------------------------------------------------------
head('Summary');

if (failures === 0 && warnings === 0) {
  console.log(`  ${C.green}Everything checks out.${C.reset}\n`);
  console.log(`  Next:  ${C.bold}npm run dev${C.reset}  then open http://localhost:3000\n`);
} else if (failures === 0) {
  console.log(`  ${C.green}Setup is usable${C.reset} with ${warnings} warning(s) above.\n`);
  console.log(`  Next:  ${C.bold}npm run dev${C.reset}  then open http://localhost:3000\n`);
} else {
  console.log(`  ${C.red}${failures} problem(s) to fix${C.reset}${warnings ? `, ${warnings} warning(s)` : ''}.\n`);
}

process.exit(failures > 0 ? 1 : 0);
