// B38a, sign-out stops sharing and clears the session whatever the network says (08 §5.7 logout, L-2; 05 §6.1). The
// tests use the app's real client (supabase-js / auth-js 2.118) over a store in memory and a fetch that can be made to
// fail: an expired access token whose refresh cannot reach GoTrue makes auth-js's own signOut answer an error BEFORE
// it removes anything, so before this piece the session stayed stored, nothing was emitted and the sharing went on.
import { createSupabase } from '../../../lib/supabase';
import { SIGN_OUT_WAIT_MS, signOutOnThisPhone, type SignOutHerePorts } from '../sign-out-here';

const KEY = 'sb-cousj-auth-token';
const URL = 'http://api.test';

function jwt(exp: number): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'u1', exp, role: 'authenticated' })}.sig`;
}

function memory(initial: Record<string, string>) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => Promise.resolve(map.get(key) ?? null),
    setItem: (key: string, value: string) => {
      map.set(key, value);
      return Promise.resolve();
    },
    removeItem: (key: string) => {
      map.delete(key);
      return Promise.resolve();
    },
  };
}

function storedSession(expiresAt: number) {
  const session = {
    access_token: jwt(expiresAt),
    refresh_token: 'refresh-1',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    user: { id: 'u1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
  };
  return {
    [KEY]: JSON.stringify(session),
    [`${KEY}-user`]: JSON.stringify({ user: session.user }),
    [`${KEY}-code-verifier`]: 'verifier',
  };
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

const clients: { auth: { stopAutoRefresh(): Promise<void> } }[] = [];
afterEach(async () => {
  jest.useRealTimers();
  for (const client of clients.splice(0)) await client.auth.stopAutoRefresh();
});

async function setup(options: { expired: boolean; online: boolean }) {
  // Opened with a valid session, as an app that has been running; the token then runs out while it is open.
  const store = memory(storedSession(nowSeconds() + 3600));
  const order: string[] = [];
  const fetchMock = jest.fn((input: unknown) => {
    const path = new globalThis.URL(String(input)).pathname;
    order.push(`fetch ${path}`);
    if (!options.online) return Promise.reject(new TypeError('Network request failed'));
    return Promise.resolve(new Response(null, { status: 204 }));
  });
  const client = createSupabase(
    { supabaseUrl: URL, supabasePublishableKey: 'publishable' },
    { storage: store, fetch: fetchMock as unknown as typeof fetch },
  );
  clients.push(client);
  await client.auth.initialize();
  if (options.expired) {
    store.map.clear();
    for (const [key, value] of Object.entries(storedSession(nowSeconds() - 600)))
      store.map.set(key, value);
  }
  order.length = 0;
  const events: string[] = [];
  client.auth.onAuthStateChange((event) => {
    events.push(event);
  });
  const ports: SignOutHerePorts = {
    endSharing: jest.fn(() => {
      order.push('endSharing');
      return Promise.resolve();
    }),
    removeChannels: jest.fn(() => {
      order.push('channels');
      return Promise.resolve([]);
    }),
    unregisterPush: jest.fn(() => {
      order.push('push');
      return Promise.resolve();
    }),
    auth: client.auth,
    store,
    storageKey: KEY,
  };
  return { store, order, events, ports, client };
}

describe('signOutOnThisPhone', () => {
  it('with an expired sign-in and no network: ends sharing, removes the session and says SIGNED_OUT', async () => {
    const { store, events, ports, order } = await setup({ expired: true, online: false });
    await signOutOnThisPhone(ports);
    expect([...store.map.keys()]).toEqual([]);
    expect(events).toContain('SIGNED_OUT');
    expect(order[0]).toBe('endSharing');
  });

  it('with a valid sign-in and no network: the same, the session is gone on this phone', async () => {
    const { store, events, ports } = await setup({ expired: false, online: false });
    await signOutOnThisPhone(ports);
    expect([...store.map.keys()]).toEqual([]);
    expect(events).toContain('SIGNED_OUT');
  });

  it('online: ends sharing before the push token and the network call, and says SIGNED_OUT once', async () => {
    const { store, events, ports, order } = await setup({ expired: false, online: true });
    await signOutOnThisPhone(ports);
    expect([...store.map.keys()]).toEqual([]);
    expect(events.filter((event) => event === 'SIGNED_OUT')).toHaveLength(1);
    expect(order.slice(0, 3)).toEqual(['endSharing', 'channels', 'push']);
    expect(order).toContain('fetch /auth/v1/logout');
  });

  it('a step that throws does not keep the member signed in', async () => {
    const { store, events, ports } = await setup({ expired: true, online: false });
    ports.endSharing = jest.fn(() => Promise.reject(new Error('task')));
    ports.removeChannels = jest.fn(() => Promise.reject(new Error('socket')));
    ports.unregisterPush = jest.fn(() => Promise.reject(new Error('push')));
    await signOutOnThisPhone(ports);
    expect([...store.map.keys()]).toEqual([]);
    expect(events).toContain('SIGNED_OUT');
  });

  it('a store that cannot be read still settles, and the client has been asked to sign out', async () => {
    const { ports } = await setup({ expired: true, online: false });
    const signOut = jest.fn(() => Promise.reject(new Error('boom')));
    await expect(
      signOutOnThisPhone({
        ...ports,
        auth: { signOut } as unknown as SignOutHerePorts['auth'],
        store: {
          getItem: () => Promise.reject(new Error('unreadable')),
          removeItem: () => Promise.resolve(),
        },
      }),
    ).resolves.toBeUndefined();
    expect(signOut).toHaveBeenCalled();
  });

  it('GoTrue that does not answer: the phone is signed out after the wait, and auth-js is told', async () => {
    const { store, ports } = await setup({ expired: false, online: true });
    jest.useFakeTimers();
    let calls = 0;
    const signOut = jest.fn(() => {
      calls += 1;
      return calls === 1 ? new Promise<never>(() => undefined) : Promise.resolve({ error: null });
    });
    const done = signOutOnThisPhone({
      ...ports,
      auth: { signOut } as unknown as SignOutHerePorts['auth'],
    });
    await jest.advanceTimersByTimeAsync(SIGN_OUT_WAIT_MS + 10);
    await done;
    expect([...store.map.keys()]).toEqual([]);
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  it('an answer with an error removes the stored session and asks auth-js once more', async () => {
    const { store, ports } = await setup({ expired: false, online: true });
    const error = Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError' });
    let calls = 0;
    const signOut = jest.fn(() => {
      calls += 1;
      return Promise.resolve({ error: calls === 1 ? error : null });
    });
    await signOutOnThisPhone({
      ...ports,
      auth: { signOut } as unknown as SignOutHerePorts['auth'],
    });
    expect([...store.map.keys()]).toEqual([]);
    expect(signOut).toHaveBeenCalledTimes(2);
  });
});
