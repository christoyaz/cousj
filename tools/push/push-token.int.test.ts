// B13a, the push-token RPCs through PostgREST as the app calls them (design 03 §4.1, §1.1; 08 §6.3, §14; 09
// §4.4 "every new RPC path the app calls"), live against the local stack: a persona signs in through Keycloak
// and GoTrue (PKCE, the same sign-in as tools/realtime/user-topic.int.test.ts) and registers, then unregisters,
// a fictitious Expo token. Proven here: POST /rpc/register_push_token and /rpc/unregister_push_token work for
// the member; the token table is never readable through the API; a bad token is a 400 invalid_input with its
// errors.* hint; anon is refused; the inbox reads only the member's own rows. Needs `pnpm dev:up`.
// The token row and the rate-limit counter this file writes are deleted at the end; fictitious personas only.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join as joinPath } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_CONTAINER } from '../checks/lib/containers.ts';
import { repoRoot } from '../checks/lib/repo.ts';
import { PERSONA_PASSWORD } from '../keycloak/realm.ts';

const API = process.env['SUPABASE_API_URL'] ?? 'http://127.0.0.1:54321';
const AUTH = `${API}/auth/v1`;
const REST = `${API}/rest/v1`;
const REDIRECT = 'cousj-dev://auth/callback';
const TOKEN = `ExponentPushToken[b13a-int-${randomUUID().slice(0, 8)}]`;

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

/** psql in the database container, as the owner (the clean-up and the owner's view of the row). */
function psql(sql: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: sql, encoding: 'utf8' },
  ).trim();
}

let jwt = '';
/** The signed-in member's account id: the JWT's sub (GoTrue's id, not the fixture's). */
let uid = '';
const call = (path: string, body: unknown, bearer: string | null): Promise<Response> =>
  fetch(`${REST}/${path}`, {
    method: 'POST',
    headers: {
      apikey: KEY,
      'content-type': 'application/json',
      ...(bearer === null ? {} : { authorization: `Bearer ${bearer}` }),
    },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  jwt = await signIn('maya.khoury'); // U-ACC
  const payload = jwt.split('.')[1] ?? '';
  uid = (JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub: string }).sub;
});

afterAll(() => {
  psql(`delete from public.push_tokens where token = '${TOKEN}';
delete from private.rate_limit_counters where action like 'register_push_token@%' and subject = '${uid}';`);
});

describe('register_push_token and unregister_push_token through PostgREST (03 §4.1)', () => {
  it('registers the member’s token, which the owner sees under the member’s id', async () => {
    const response = await call(
      'rpc/register_push_token',
      { p_token: TOKEN, p_platform: 'android', p_app_version: '1.0.0' },
      jwt,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ registered: true });
    expect(
      psql(`select user_id || ' ' || platform from public.push_tokens where token = '${TOKEN}';`),
    ).toBe(`${uid} android`);
  });

  it('never lets the member read the token table (08 §6.3: tokens are credentials)', async () => {
    const response = await fetch(`${REST}/push_tokens?select=token`, {
      headers: { apikey: KEY, authorization: `Bearer ${jwt}` },
    });
    expect(response.ok).toBe(false);
  });

  it('refuses a token that is not an Expo token with 400 invalid_input and its errors.* hint', async () => {
    const response = await call(
      'rpc/register_push_token',
      { p_token: 'not-a-token', p_platform: 'android', p_app_version: '1.0.0' },
      jwt,
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { message?: string; hint?: string; details?: string };
    expect(body.message).toBe('invalid_input');
    expect(body.hint).toBe('errors.invalid_input');
    expect(JSON.parse(body.details ?? '{}')).toEqual({ field: 'token', rule: 'format' });
  });

  it('refuses anon (no session)', async () => {
    const response = await call(
      'rpc/register_push_token',
      { p_token: TOKEN, p_platform: 'android', p_app_version: '1.0.0' },
      null,
    );
    expect([401, 403]).toContain(response.status);
  });

  it('reads the inbox through RLS: only the member’s own rows', async () => {
    const response = await fetch(`${REST}/notifications?select=user_id`, {
      headers: { apikey: KEY, authorization: `Bearer ${jwt}` },
    });
    expect(response.status).toBe(200);
    const rows = (await response.json()) as { user_id: string }[];
    expect(rows.every((row) => row.user_id === uid)).toBe(true);
  });

  it('unregisters the token at logout, and a second call is a no-op', async () => {
    const first = await call('rpc/unregister_push_token', { p_token: TOKEN }, jwt);
    expect(await first.json()).toEqual({ removed: true });
    const second = await call('rpc/unregister_push_token', { p_token: TOKEN }, jwt);
    expect(await second.json()).toEqual({ removed: false });
    expect(psql(`select count(*) from public.push_tokens where token = '${TOKEN}';`)).toBe('0');
  });
});
