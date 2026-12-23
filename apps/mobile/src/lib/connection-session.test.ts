// B47: the offline check wraps the fetch of the sign-in client, so: a slow or missing answer never signs the
// member out or drops the stored session, and the check writes nothing to the log, no token and no address.
import { getConnection, resetConnection, startConnectionWatch, watchFetch } from './connection';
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
  const access = [b64url({ alg: 'ES256' }), b64url({ sub, exp }), 'signature'].join('.');
  const session = {
    access_token: access,
    refresh_token: REFRESH,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: { id: sub, aud: 'authenticated', email: 'maya@cousj.test' },
  };
  const items = new Map([[SESSION_STORAGE_KEY, JSON.stringify(session)]]);
  return {
    items,
    getItem: (key: string) => Promise.resolve(items.get(key) ?? null),
    setItem: (key: string, value: string) => Promise.resolve(void items.set(key, value)),
    removeItem: (key: string) => Promise.resolve(void items.delete(key)),
  };
}

const offline: typeof fetch = () => Promise.reject(new TypeError('Network request failed'));
const slow: typeof fetch = () =>
  new Promise((_resolve, reject) => {
    setTimeout(() => reject(new TypeError('Network request timed out')), 45_000);
  });
const status =
  (code: number): typeof fetch =>
  () =>
    Promise.resolve(new Response('<html>gateway</html>', { status: code }));

const logged: unknown[][] = [];
beforeEach(() => {
  jest.useFakeTimers();
  resetConnection();
  logged.length = 0;
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    jest.spyOn(console, level).mockImplementation((...args: unknown[]) => void logged.push(args));
  }
});
afterEach(() => {
  resetConnection();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe.each([
  ['no network', offline],
  ['an answer that takes 45 s and fails', slow],
  ['502', status(502)],
  ['503', status(503)],
  ['504', status(504)],
])('the sign-in client behind the check, with %s', (_name, base) => {
  it.each([
    ['still valid', 60],
    ['expired', -60],
  ])(
    'keeps the stored session, access token %s, and never signs out',
    async (_token, inSeconds) => {
      const storage = stored(inSeconds);
      const fetch = jest.fn(base);
      const client = createSupabase(env, { storage, fetch: watchFetch(fetch) });
      const events: string[] = [];
      client.auth.onAuthStateChange((event) => void events.push(event));
      const reading = client.auth.getSession();
      await jest.advanceTimersByTimeAsync(300_000);
      await reading;
      await client.auth.stopAutoRefresh();
      expect(fetch).toHaveBeenCalled();
      expect(events).not.toContain('SIGNED_OUT');
      expect(storage.items.get(SESSION_STORAGE_KEY)).toContain(REFRESH);
      // The library may warn of the failed refresh; neither it nor the check names the token.
      expect(logged.map(String).join('\n')).not.toContain(REFRESH);
    },
  );
});

describe('the check writes nothing to the log', () => {
  it('through failed, given-up, answered and probed requests, and keeps only a flag and a time', async () => {
    const watch = startConnectionWatch({
      probe: () => Promise.resolve(false),
      appState: { addEventListener: () => ({ remove: () => undefined }) },
    });
    const url = `${env.supabaseUrl}/rest/v1/rpc/get_home?apikey=${REFRESH}&who=maya@cousj.test`;
    const controller = new AbortController();
    controller.abort();
    await watchFetch(status(200))(url);
    await expect(watchFetch(offline)(url)).rejects.toThrow();
    await expect(watchFetch(offline)(url, { signal: controller.signal })).rejects.toThrow();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(Object.keys(getConnection()).sort()).toEqual(['lastLoadedAt', 'offline']);
    expect(logged).toEqual([]);
    watch.remove();
  });
});
