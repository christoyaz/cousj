// B38a, sign-out stops sharing and clears the session whatever the network says (08 §5.7 logout, L-2; 05 §6.1). The
// tests use the app's real client (supabase-js / auth-js 2.118) over a store in memory and a fetch that can be made to
// fail: an expired access token whose refresh cannot reach GoTrue makes auth-js's own signOut answer an error BEFORE
// it removes anything, so before this piece the session stayed stored, nothing was emitted and the sharing went on.
import { createSupabase } from '../../../lib/supabase';
import { signOutOnThisPhone, type SignOutHerePorts } from '../sign-out-here';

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

async function setup(options: { expired: boolean; online: boolean; hangLogout?: boolean }) {
  // Opened with a valid session, as an app that has been running; the token then runs out while it is open.
  const store = memory(storedSession(nowSeconds() + 3600));
  const order: string[] = [];
  const hung: (() => void)[] = [];
  const fetchMock = jest.fn((input: unknown) => {
    const path = new globalThis.URL(String(input)).pathname;
    order.push(`fetch ${path}`);
    if (options.hangLogout === true && path.endsWith('/logout')) {
      return new Promise<Response>((resolve) => {
        hung.push(() => resolve(new Response(null, { status: 204 })));
      });
    }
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
    removeExport: jest.fn(() => {
      order.push('export');
    }),
    clearOfflineCards: jest.fn(() => {
      order.push(`offline, ${store.map.size} stored`);
      return Promise.resolve();
    }),
    auth: client.auth,
    revoke: (token) => client.auth.admin.signOut(token, 'local'),
    store,
    storageKey: KEY,
    prepareProviderSignOut: () => Promise.resolve(null),
  };
  return { store, order, events, ports, client, hung };
}

describe('signOutOnThisPhone', () => {
  it('asks about the provider only once nothing is stored, so that read cannot refresh the session back', async () => {
    const { store, events, ports, client, order } = await setup({ expired: false, online: true });
    // Run out only after the listener's own first read, so any refresh below is the sign-out's.
    await client.auth.getSession();
    for (const [key, value] of Object.entries(storedSession(nowSeconds() - 600)))
      store.map.set(key, value);
    order.length = 0;
    const seen: unknown[] = [];
    await signOutOnThisPhone({
      ...ports,
      // What the config read does first in supabase-js: it asks auth-js for the session.
      prepareProviderSignOut: async () => {
        seen.push([...store.map.keys()].length, events.includes('SIGNED_OUT'));
        await client.auth.getSession();
        return null;
      },
    });
    expect(seen).toEqual([0, true]);
    expect(order.filter((step) => step.includes('/token'))).toEqual([]);
    expect([...store.map.keys()]).toEqual([]);
  });

  it('with an expired sign-in and no network: ends sharing, removes the session and says SIGNED_OUT', async () => {
    const { store, events, ports, order } = await setup({ expired: true, online: false });
    await signOutOnThisPhone(ports);
    expect([...store.map.keys()]).toEqual([]);
    expect(events).toContain('SIGNED_OUT');
    expect(order[0]).toBe('endSharing');
    // A data export still in the cache goes with the member who asked for it (05 M60).
    expect(order).toContain('export');
    // The cards go after the session, so no save that starts later finds a member (B96).
    expect(order).toContain('offline, 0 stored');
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
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(order).toContain('fetch /auth/v1/logout');
  });

  it('a step that throws does not keep the member signed in', async () => {
    const { store, events, ports } = await setup({ expired: true, online: false });
    ports.endSharing = jest.fn(() => Promise.reject(new Error('task')));
    ports.removeChannels = jest.fn(() => Promise.reject(new Error('socket')));
    ports.unregisterPush = jest.fn(() => Promise.reject(new Error('push')));
    ports.removeExport = jest.fn(() => {
      throw new Error('cache');
    });
    ports.clearOfflineCards = jest.fn(() => Promise.reject(new Error('disk')));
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

  it('GoTrue that never answers the logout: the page is released, and a later sign-in is not undone', async () => {
    const { store, events, ports, client, hung } = await setup({
      expired: false,
      online: true,
      hangLogout: true,
    });
    await signOutOnThisPhone(ports); // the logout call hangs; the removal and SIGNED_OUT must not wait for it
    expect([...store.map.keys()]).toEqual([]);
    expect(events).toContain('SIGNED_OUT');
    expect(hung.length).toBeGreaterThan(0);
    // the next member signs in (the client saves their session) while the first logout is still pending
    for (const [key, value] of Object.entries(storedSession(nowSeconds() + 3600)))
      store.map.set(key, value.replace('u1', 'u2'));
    for (const release of hung) release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(store.map.has(KEY)).toBe(true);
    expect((await client.auth.getSession()).data.session?.user.id).toBe('u2');
  });

  it('revokes the server session with the access token it held, and not with one that ran out', async () => {
    const valid = await setup({ expired: false, online: true });
    const revokeValid = jest.fn(() => Promise.resolve({ error: null }));
    const held = JSON.parse(valid.store.map.get(KEY) ?? '{}') as { access_token: string };
    await signOutOnThisPhone({ ...valid.ports, revoke: revokeValid });
    expect(revokeValid).toHaveBeenCalledWith(held.access_token);
    const expired = await setup({ expired: true, online: true });
    const revokeExpired = jest.fn(() => Promise.resolve({ error: null }));
    await signOutOnThisPhone({ ...expired.ports, revoke: revokeExpired });
    expect(revokeExpired).not.toHaveBeenCalled();
    expect([...expired.store.map.keys()]).toEqual([]);
  });

  it('a revoke that fails or throws changes nothing on the phone', async () => {
    const { store, events, ports } = await setup({ expired: false, online: false });
    await signOutOnThisPhone({ ...ports, revoke: () => Promise.reject(new Error('offline')) });
    expect([...store.map.keys()]).toEqual([]);
    expect(events).toContain('SIGNED_OUT');
  });

  it('does not wait longer than a second for auth-js to answer the emitting signOut', async () => {
    const { store, ports } = await setup({ expired: false, online: true });
    jest.useFakeTimers();
    const signOut = jest.fn(() => new Promise<never>(() => undefined)); // auth-js busy with its start-up
    let done = false;
    void signOutOnThisPhone({
      ...ports,
      auth: { signOut } as unknown as SignOutHerePorts['auth'],
    }).then(() => {
      done = true;
    });
    await jest.advanceTimersByTimeAsync(500);
    expect(done).toBe(false);
    await jest.advanceTimersByTimeAsync(600);
    expect(done).toBe(true);
    expect([...store.map.keys()]).toEqual([]);
  });

  it('waits for the sharing to end before it touches the session', async () => {
    const { store, ports } = await setup({ expired: false, online: false });
    let release: () => void = () => undefined;
    ports.endSharing = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const done = signOutOnThisPhone(ports);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(store.map.has(KEY)).toBe(true); // still signed in while the position is being stopped
    release();
    await done;
    expect([...store.map.keys()]).toEqual([]);
  });
});
