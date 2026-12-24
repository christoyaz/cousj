// Signs a seeded staff persona in to the console for real, against the local stack (design 06 §4.2, §4.5): the
// Keycloak form, then the second factor. MFA stays on: the code is computed from the key the /mfa page shows
// (RFC 6238, HMAC-SHA1, base32, 30 s step). The key lives in the caller's Map only, never in a file. Local only:
// a factor left by an earlier run is deleted from the local database so the persona enrols again.
import { expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { PERSONA_PASSWORD } from '../../../tools/keycloak/realm.ts';
import { en } from '../e2e/fixtures';

const PERSONAS = { moderator: 'lina.fares', admin: 'joseph.chahine' } as const;
export type Persona = keyof typeof PERSONAS;

const STEP_S = 30;
const DB_CONTAINER = 'supabase_db_cousj';

function base32(key: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of key.toUpperCase().replace(/[\s=]/g, '')) {
    const value = alphabet.indexOf(char);
    if (value < 0) throw new Error('totp: the key is not base32');
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2)));
}

/** The 6-digit code of a base32 key at a time in milliseconds. */
export function totp(key: string, atMs: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / 1000 / STEP_S)));
  const mac = createHmac('sha1', base32(key)).update(counter).digest();
  const offset = (mac.at(-1) ?? 0) & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Refuses any console that is not on this machine: the reset below must never meet a shared database. */
export function assertLocal(url: string): void {
  const { hostname } = new URL(url);
  if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
    throw new Error(`totp sign-in: ${hostname} is not this machine`);
  }
}

/** Refuses a Docker that is not this machine's socket, for the same reason (as tools/ops/restore-drill-local.ts). */
export function assertLocalDocker(endpoint: string, dockerHost: string | undefined): void {
  const used = dockerHost ?? endpoint;
  if (!used.startsWith('unix://') && !used.startsWith('npipe://')) {
    throw new Error(`totp sign-in: ${used} is not this machine’s Docker`);
  }
}

function deleteFactors(username: string): void {
  if (!/^[a-z]+\.[a-z]+$/.test(username)) throw new Error('totp sign-in: not a persona name');
  const context = ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'];
  assertLocalDocker(
    execFileSync('docker', context, { encoding: 'utf8', timeout: 30_000 }).trim(),
    process.env['DOCKER_HOST'],
  );
  execFileSync(
    'docker',
    [
      ...['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-qc'],
      `delete from auth.mfa_factors where user_id in (select id from auth.users where email = '${username}@demo.usj.test')`,
    ],
    { timeout: 30_000 },
  );
}

/** A code with at least 3 seconds of its window left, so it is still good when the server reads it. */
export async function freshCode(page: Page, key: string): Promise<string> {
  const left = STEP_S - ((Date.now() / 1000) % STEP_S);
  if (left < 3) await page.waitForTimeout((left + 0.5) * 1000);
  return totp(key, Date.now());
}

/** Leaves the page signed in on the Overview. With a key in `totpSecrets` it answers the code, else it enrols. */
export async function signInAsStaff(
  page: Page,
  { persona, totpSecrets }: { persona: Persona; totpSecrets: Map<string, string> },
): Promise<void> {
  const username = PERSONAS[persona];
  await page.goto('/login');
  assertLocal(page.url());
  if (!totpSecrets.has(username)) deleteFactors(username);
  await page.getByRole('button', { name: en('console.login.button') }).click();
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="password"]').fill(PERSONA_PASSWORD);
  await page.locator('[type="submit"]').click();
  await expect(page).toHaveURL('/mfa');

  let key = totpSecrets.get(username);
  if (key === undefined) {
    key = (await page.locator('main code').textContent()) ?? '';
    totpSecrets.set(username, key);
  }
  await page.getByLabel(en('console.mfa.code')).fill(await freshCode(page, key));
  await page.getByRole('button', { name: en('console.mfa.verify') }).click();
  // Not an expect: a failed one saves a snapshot of the page, which on /mfa shows the TOTP key.
  await page.waitForURL('/', { timeout: 15_000 });
}
