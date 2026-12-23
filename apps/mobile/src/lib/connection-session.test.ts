// B47: the offline check wraps the fetch of the sign-in client, so: a slow or missing answer never signs the
// member out or drops the stored session, and the check writes nothing to the log, no token and no address.
import {
  CONFIRM_AFTER_MS,
  getConnection,
  healthProbe,
  resetConnection,
  startConnectionWatch,
  watchFetch,
} from './connection';
import { SESSION_STORAGE_KEY, createSupabase, getSupabase } from './supabase';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: jest.fn(),
  getRandomValues: jest.fn(),
}));
jest.mock('expo-constants', () => ({ expoConfig: { extra: { appEnv: 'development' } } }));
jest.mock('./env', () => ({
  getEnv: () => ({
    supabaseUrl: 'http://api.127.0.0.1.sslip.io:54321',
    supabasePublishableKey: 'sb_publishable_0000000000000000',
  }),
}));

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
      expect(
        JSON.stringify(logged, (_key, value: unknown) =>
          value instanceof Error ? value.message : value,
        ),
      ).not.toContain(REFRESH);
    },
  );
});

describe('the check writes nothing to the log', () => {
  it('through failed, given-up, answered and probed requests, and keeps only a flag and a time', async () => {
    const watch = startConnectionWatch({
      probe: healthProbe(env.supabaseUrl, REFRESH, offline),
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

describe('the sign-in client behind the check, with a slow answer that succeeds', () => {
  it('saves the refreshed session after 45 s, and never signs out', async () => {
    const storage = stored(-60);
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const fresh = {
      access_token: [b64url({ alg: 'ES256' }), b64url({ sub: 'x', exp }), 'signature'].join('.'),
      refresh_token: 'fictitious-refresh-8b22',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: exp,
      user: { id: 'x', aud: 'authenticated' },
    };
    const base: typeof fetch = () =>
      new Promise((resolve) => {
        setTimeout(() => resolve(new Response(JSON.stringify(fresh), { status: 200 })), 45_000);
      });
    const client = createSupabase(env, { storage, fetch: watchFetch(base) });
    const events: string[] = [];
    client.auth.onAuthStateChange((event) => void events.push(event));
    const reading = client.auth.getSession();
    await jest.advanceTimersByTimeAsync(60_000);
    await reading;
    await client.auth.stopAutoRefresh();
    expect(events).not.toContain('SIGNED_OUT');
    expect(storage.items.get(SESSION_STORAGE_KEY)).toContain('fictitious-refresh-8b22');
  });
});

describe('an answer that arrives while the probe is out', () => {
  it.each(['after a failed request', 'on return to the front'])(
    'wins over the probe that then fails, %s',
    async (how) => {
      let fail: (reached: boolean) => void = () => undefined;
      let front: (state: string) => void = () => undefined;
      const watch = startConnectionWatch({
        probe: () => new Promise((resolve) => void (fail = resolve)),
        appState: {
          addEventListener: (_type, listener) => {
            front = listener;
            return { remove: () => undefined };
          },
        },
      });
      if (how === 'after a failed request') {
        await expect(watchFetch(offline)(env.supabaseUrl)).rejects.toThrow();
        await jest.advanceTimersByTimeAsync(CONFIRM_AFTER_MS);
      } else {
        front('active');
      }
      await watchFetch(status(200))(env.supabaseUrl);
      fail(false);
      await jest.advanceTimersByTimeAsync(CONFIRM_AFTER_MS);
      fail(false);
      await jest.advanceTimersByTimeAsync(0);
      expect(getConnection().offline).toBe(false);
      watch.remove();
    },
  );
});

describe('getSupabase', () => {
  it("has the check on the app's client: a lost request and a lost probe read as offline", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = offline;
    try {
      // The query is lazy: `then` is what sends it.
      const reading = getSupabase()
        .rpc('get_public_config')
        .then((answer) => answer);
      await jest.advanceTimersByTimeAsync(60_000);
      await reading;
      expect(getConnection().offline).toBe(true);
    } finally {
      await getSupabase().auth.stopAutoRefresh();
      globalThis.fetch = original;
    }
  });
});
