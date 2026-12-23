// A token refresh ends the session only on a clear refusal from the sign-in server: a refresh token that is
// revoked, expired or reused, a banned member, or a refusal of our token hook. A firewall page, a rate limit
// or a cut connection keeps the member signed in (B47). The real auth-js client, on a stored session.
import { keepSession } from './keep-session';
import { SESSION_STORAGE_KEY, createSupabase } from './supabase';

const env = {
  supabaseUrl: 'http://api.127.0.0.1.sslip.io:54321',
  supabasePublishableKey: 'sb_publishable_0000000000000000',
};
const REFRESH = 'fictitious-refresh-7a11';

const b64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A stored session whose access token expires `inSeconds` from now. */
function stored(inSeconds: number) {
  const exp = Math.floor(Date.now() / 1000) + inSeconds;
  const sub = '5b000000-0000-4000-8000-000000000001';
  const session = {
    access_token: [b64url({ alg: 'ES256' }), b64url({ sub, exp }), 'signature'].join('.'),
    refresh_token: REFRESH,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: { id: sub, aud: 'authenticated' },
  };
  const items = new Map([[SESSION_STORAGE_KEY, JSON.stringify(session)]]);
  return {
    items,
    getItem: (key: string) => Promise.resolve(items.get(key) ?? null),
    setItem: (key: string, value: string) => Promise.resolve(void items.set(key, value)),
    removeItem: (key: string) => Promise.resolve(void items.delete(key)),
  };
}

const answer =
  (status: number, body: object | string, headers: Record<string, string> = {}) =>
  () =>
    Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }),
    );

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** Reads the session once, which refreshes it, and lets every retry run. */
async function refresh(base: typeof fetch, inSeconds = -60) {
  const storage = stored(inSeconds);
  const fetch = jest.fn(base);
  const client = createSupabase(env, { storage, fetch });
  const events: string[] = [];
  client.auth.onAuthStateChange((event) => void events.push(event));
  const read = async () => {
    const reading = client.auth.getSession();
    await jest.advanceTimersByTimeAsync(40_000);
    await reading;
  };
  await read();
  await client.auth.stopAutoRefresh();
  return { client, fetch, events, storage, read };
}

const kept = (run: Awaited<ReturnType<typeof refresh>>) => {
  expect(run.events).not.toContain('SIGNED_OUT');
  expect(run.storage.items.get(SESSION_STORAGE_KEY)).toContain(REFRESH);
};

describe('a clear refusal from the sign-in server ends the session', () => {
  it.each([
    ['revoked', 400, { code: 400, error_code: 'refresh_token_not_found' }],
    ['reused', 400, { code: 400, error_code: 'refresh_token_already_used' }],
    ['expired', 400, { code: 400, error_code: 'session_expired' }],
    ['of a session that is gone', 400, { code: 400, error_code: 'session_not_found' }],
    ['the server calls not valid', 400, { code: 400, error_code: 'validation_failed' }],
    ['of a banned member', 400, { code: 400, error_code: 'user_banned' }],
    ['banned, in the newer shape', 400, { code: 'user_banned', message: 'Banned' }],
    ['refused by the hook: not eligible', 403, { code: 403, msg: 'not_eligible' }],
    ['refused by the hook: account leaving', 403, { code: 403, msg: 'account_inactive' }],
    ['past the 30 days', 401, { code: 401, msg: 'reauth_required' }],
  ])('a refresh token %s', async (_name, status, body) => {
    const run = await refresh(answer(status, body));
    expect(run.events).toContain('SIGNED_OUT');
    expect(run.storage.items.has(SESSION_STORAGE_KEY)).toBe(false);
  });
});

describe('anything else keeps the member signed in', () => {
  it.each([
    ['a firewall page, 403', answer(403, '<html>Request blocked</html>')],
    ['a firewall page, 400', answer(400, '<html>Bad request</html>')],
    ['a gateway page, 404', answer(404, '<html>Not found</html>')],
    ["a firewall's JSON, 403", answer(403, { message: 'blocked' })],
    ["the gateway's key refusal, 401", answer(401, { message: 'Invalid API key' })],
    ['a rate limit page, 429', answer(429, '<html>Slow down</html>')],
    [
      "the server's rate limit, 429",
      answer(429, { code: 429, error_code: 'over_request_rate_limit' }),
    ],
    ['a server error, 500', answer(500, { code: 500, error_code: 'unexpected_failure' })],
    ['a 200 that is JSON but holds no session', answer(200, { status: 'blocked' })],
    ['a cut connection', () => Promise.reject(new TypeError('Network request failed'))],
  ])('%s', async (_name, base) => {
    kept(await refresh(base));
    kept(await refresh(base, 60));
  });
});

describe('after a 429 it waits before asking again', () => {
  const url = `${env.supabaseUrl}/auth/v1/token?grant_type=refresh_token`;

  it.each([
    ['as long as Retry-After says', { 'retry-after': '120' }, 120_000],
    ['60 s when the answer does not say', {}, 60_000],
  ])('%s', async (_name, headers, wait) => {
    const base = jest.fn(answer(429, 'slow down', headers));
    const fetch = keepSession(base);
    await fetch(url, { method: 'POST' });
    await jest.advanceTimersByTimeAsync(wait - 1);
    // Inside the wait: answered here, as something to try again later, with nothing sent.
    expect((await fetch(url, { method: 'POST' })).status).toBe(503);
    expect(base).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    await fetch(url, { method: 'POST' });
    expect(base).toHaveBeenCalledTimes(2);
  });

  it('waits at most 5 minutes, whatever Retry-After says', async () => {
    const base = jest.fn(answer(429, 'slow down', { 'retry-after': '86400' }));
    const fetch = keepSession(base);
    await fetch(url);
    await jest.advanceTimersByTimeAsync(300_000);
    await fetch(url);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it('holds back only the refresh: signing in again is sent', async () => {
    const base = jest.fn(answer(429, 'slow down'));
    const fetch = keepSession(base);
    await fetch(url);
    await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=pkce`);
    expect(base).toHaveBeenCalledTimes(2);
  });
});

describe('other sign-in requests are left as the server answered', () => {
  it('a refused sign-in keeps its status', async () => {
    const client = createSupabase(env, {
      storage: stored(3600),
      fetch: answer(403, { code: 403, msg: 'nope' }),
    });
    const { error } = await client.auth.signInWithPassword({
      email: 'maya@cousj.test',
      password: 'fictitious',
    });
    expect(error?.status).toBe(403);
  });
});
