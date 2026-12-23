// B47, design 08 §14.3: PT-RATE-01 and PT-RATE-02 over HTTP, as a script would run them, live against the local
// stack. A persona signs in through Keycloak and GoTrue (PKCE, as tools/push/push-token.int.test.ts) and searches
// through PostgREST. PT-RATE-01: 60 searches in 10 minutes pass and the 61st is 429 with retry_after_s.
// PT-RATE-02: a scan of pickup pins over a grid stops at the cap, switching the campus does not reset it (AC-02),
// and the refused calls are not counted; the counters the search flag reads hold exactly the searches that ran
// (the flag itself, admin_list_search_flags, needs a moderator with MFA: supabase/tests/database/80-limits).
// PT-RATE-03's request and invite floods are pgTAP (24-request-rpcs, 58-invites-limits); PT-RATE-04 is the edge's
// limit on /auth/v1 (Caddy), run against staging (evidence/pentest). Needs `pnpm dev:up`. Fictitious personas
// only; this member's search counters are deleted before and after.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { join as joinPath } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { PERSONA_PASSWORD } from '../keycloak/realm.ts';
import { psql } from '../security/db.ts';

const API = process.env['SUPABASE_API_URL'] ?? 'http://127.0.0.1:54321';
const AUTH = `${API}/auth/v1`;
const REST = `${API}/rest/v1`;
const REDIRECT = 'cousj-dev://auth/callback';

/** The local stack's publishable key, from the CLI (a local default, never printed). */
function publishableKey(): string {
  const fromEnv = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  const out = execFileSync(
    process.execPath,
    [joinPath(repoRoot, 'node_modules/supabase/dist/supabase.js'), 'status', '-o', 'json'],
    { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const key = (JSON.parse(out) as { PUBLISHABLE_KEY?: string }).PUBLISHABLE_KEY;
  if (key === undefined) throw new Error('supabase status: no publishable key (is the stack up?)');
  return key;
}
const KEY = publishableKey();

/** A session for a persona: Keycloak's login page, GoTrue's callback, then the PKCE code exchange. */
async function signIn(username: string): Promise<string> {
  const verifier = randomBytes(56).toString('hex');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const query = new URLSearchParams({
    provider: 'keycloak',
    redirect_to: REDIRECT,
    scopes: 'openid profile email',
    code_challenge: challenge,
    code_challenge_method: 's256',
  });
  const start = await fetch(`${AUTH}/authorize?${query}`, { redirect: 'manual' });
  const page = await fetch(start.headers.get('location') ?? '', { redirect: 'manual' });
  const jar = page.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const action = /<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/.exec(await page.text())?.[1];
  if (action === undefined) throw new Error(`${username}: no login form`);
  const login = await fetch(action.replaceAll('&amp;', '&'), {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
    body: new URLSearchParams({ username, password: PERSONA_PASSWORD, credentialId: '' }),
  });
  const back = await fetch(login.headers.get('location') ?? '', { redirect: 'manual' });
  const code = new URL(back.headers.get('location') ?? '').searchParams.get('code');
  if (code === null) throw new Error(`${username}: no code in the redirect`);
  const token = await fetch(`${AUTH}/token?grant_type=pkce`, {
    method: 'POST',
    headers: { apikey: KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  if (!token.ok) throw new Error(`${username}: the code exchange failed (${String(token.status)})`);
  return ((await token.json()) as { access_token: string }).access_token;
}

let jwt = '';
let uid = '';
/** True when this file finished the persona's first run itself, so it puts it back. */
let onboardedHere = false;
const campuses = new Map<string, string>();

const headers = () => ({
  apikey: KEY,
  'content-type': 'application/json',
  authorization: `Bearer ${jwt}`,
});

/** Tomorrow in Beirut, as the database reads it. */
let tomorrow = '';

/** One search for a pickup at a grid point near the campus (offsets of about 110 m). */
function search(campus: string, step: number): Promise<Response> {
  return fetch(`${REST}/rpc/search_trips`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      p_direction: 'to_campus',
      p_campus_id: campuses.get(campus),
      p_pin_lat: 33.9 + (step % 10) * 0.001,
      p_pin_lng: 35.55 + Math.floor(step / 10) * 0.001,
      p_local_date: tomorrow,
      p_local_time: '08:00',
    }),
  });
}

const counted = (window: number): number =>
  Number(
    psql(`select coalesce(sum(hits), 0) from private.rate_limit_counters
where action = 'search_trips@${String(window)}' and subject = '${uid}';`).trim(),
  );

const clearCounters = (): void => {
  psql(
    `delete from private.rate_limit_counters where action like 'search_trips@%' and subject = '${uid}';`,
  );
};

/** The 10-minute windows are fixed: a flood that straddled two would pass, so wait out a window about to end. */
async function freshWindow(): Promise<void> {
  const left = 600 - (Math.floor(Date.now() / 1000) % 600);
  if (left < 45) await new Promise((resolve) => setTimeout(resolve, (left + 1) * 1000));
}

interface Refusal {
  message?: string;
  hint?: string;
  details?: string;
}

async function expectRefused(response: Response, limit: number, window: number): Promise<void> {
  expect(response.status).toBe(429);
  const body = (await response.json()) as Refusal;
  expect(body.message).toBe('rate_limited');
  expect(body.hint).toBe('errors.rate_limited');
  const detail = JSON.parse(body.details ?? '{}') as { limit?: number; retry_after_s?: number };
  expect(detail.limit).toBe(limit);
  expect(detail.retry_after_s).toBeGreaterThan(0);
  expect(detail.retry_after_s).toBeLessThanOrEqual(window);
}

beforeAll(async () => {
  jwt = await signIn('lea.azar');
  const payload = jwt.split('.')[1] ?? '';
  uid = (JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub: string }).sub;
  // A search needs a member who finished the first run; on a fresh database this one has not.
  onboardedHere =
    psql(`update public.profile_private set onboarded_at = now()
where user_id = '${uid}' and onboarded_at is null returning 1;`).trim() !== '';
  const rows = await fetch(`${REST}/campuses?select=id,code&active=is.true`, {
    headers: headers(),
  });
  for (const row of (await rows.json()) as { id: string; code: string }[]) {
    campuses.set(row.code, row.id);
  }
  tomorrow = psql(`select ((now() at time zone 'Asia/Beirut')::date + 1)::text;`).trim();
});

beforeEach(async () => {
  await freshWindow();
  clearCounters();
});

afterAll(() => {
  clearCounters();
  if (onboardedHere) {
    psql(`update public.profile_private set onboarded_at = null where user_id = '${uid}';`);
  }
});

describe('search limits through PostgREST (08 §14.2, §14.3)', () => {
  it('PT-RATE-01: the 61st search in 10 minutes is 429 with retry_after_s', async () => {
    for (let step = 0; step < 60; step += 1) {
      const response = await search('CST', 0);
      expect(response.status, `search ${String(step + 1)}`).toBe(200);
    }
    await expectRefused(await search('CST', 0), 60, 600);
  });

  it('PT-RATE-02: a grid scan stops at the cap, on every campus, and only what ran is counted', async () => {
    let answered = 0;
    let first: Response | undefined;
    for (let step = 0; step < 100 && first === undefined; step += 1) {
      const response = await search('CST', step);
      if (response.status === 200) answered += 1;
      else first = response;
    }
    expect(answered).toBe(60);
    if (first === undefined) throw new Error('the scan was never stopped');
    await expectRefused(first, 60, 600);
    const other = [...campuses.keys()].find((code) => code !== 'CST') ?? '';
    expect(campuses.has(other)).toBe(true);
    await expectRefused(await search(other, 0), 60, 600);
    expect(counted(600)).toBe(60);
    expect(counted(86_400)).toBe(60);
  });
});
