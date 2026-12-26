// The boot gate's provider (05 §6.1, M01): on mount it reads the session (supabase-js's getSession: a session,
// none, or a stored one whose refresh failed), runs the boot runner with this build's version and platform,
// and hands the state to useBoot(). onAuthStateChange's SIGNED_IN and SIGNED_OUT run it again ("Any time:
// onAuthStateChange SIGNED_OUT → signedOut"); retry() is M01's Try again; a run that a newer one superseded
// is dropped, and unmounting unsubscribes. A session read that never answers is unreachable after 10 s, and
// at a cold start a stored session that auth-js dropped (its refresh refused) is auth.session_expired. While
// the app runs, a refused refresh is auth.session_expired too, and the SIGNED_IN that auth-js replays for a
// valid stored session at a cold start does not run the boot a second time.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import type * as SupabaseModule from '../../../lib/supabase';
import { BootProvider, useBoot, type BootValue } from '../BootProvider';
import { BOOT_TIMEOUT_MS } from '../public-config';
import {
  accountRow,
  config,
  expired,
  fakeBootClient,
  memoryStore,
  none,
  noNetwork,
  ok,
  online,
  present,
  refreshNoNetwork,
  type FakeBootClient,
  type SessionAnswer,
} from './boot-fakes';

const mockClearCards = jest.fn(() => Promise.resolve());
const mockPrune = jest.fn(() => Promise.resolve());
jest.mock('../../offline-card', () => ({
  clearOfflineCards: () => mockClearCards(),
  pruneOfflineCards: () => mockPrune(),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// The app's client when BootProvider is given none: made on first use, as getSupabase() is in the app.
let mockMakeClient: () => unknown = () => {
  throw new Error('no client in this test');
};
let mockClient: unknown;
jest.mock('../../../lib/supabase', () => ({
  ...jest.requireActual<object>('../../../lib/supabase'),
  getSupabase: () => (mockClient ??= mockMakeClient()),
}));

const mockBuild: { version: string | null } = { version: '1.0.0' };
jest.mock('../../../lib/buildInfo', () => ({
  getBuildInfo: () => ({
    version: mockBuild.version,
    build: '7',
    commit: 'abc1234',
    environment: 'test',
  }),
}));

/** Every value the probe read from useBoot(), reported after each commit. */
const report = jest.fn((value: BootValue) => value);
function Probe() {
  const value = useBoot();
  useEffect(() => {
    report(value);
  }, [value]);
  return null;
}
const current = () => report.mock.lastCall?.[0];

// React Native Testing Library 14: render, act and unmount are async.
async function mount(fake: FakeBootClient, cache = memoryStore().store) {
  return await render(
    <BootProvider client={fake.client} cache={cache}>
      <Probe />
    </BootProvider>,
  );
}

const kind = () => current()?.state?.kind;

// The platform the preset runs the suite on: a test that swaps Platform.OS puts it back.
const presetOS = Platform.OS;

beforeEach(async () => {
  report.mockClear();
  mockBuild.version = '1.0.0';
  mockClient = undefined;
  // AsyncStorage is the cache when none is injected: empty it, so no test reads what an earlier one wrote.
  await AsyncStorage.clear();
});

describe('BootProvider: the first run of the boot (05 §6.1)', () => {
  it('is booting (null) until the run lands, then active with a session and a warm server', async () => {
    const fake = fakeBootClient(present, online());
    let release: (answer: SessionAnswer) => void = () => undefined;
    fake.session = () => new Promise((resolve) => (release = resolve));
    await mount(fake);
    expect(current()?.state).toBeNull();
    await act(() => {
      release(present);
    });
    await waitFor(() => expect(current()?.state).toEqual({ kind: 'active', offline: false }));
    expect(fake.calls.sort()).toEqual(['get_my_account_state', 'get_public_config']);
  });

  it('without a session reads only get_public_config() and lands on signedOut', async () => {
    const fake = fakeBootClient(none, online());
    await mount(fake);
    await waitFor(() =>
      expect(current()?.state).toEqual({
        kind: 'signedOut',
        provider: 'keycloak',
        offline: false,
        reason: null,
      }),
    );
    expect(fake.calls).toEqual(['get_public_config']);
  });

  it('a stored session whose refresh the server refused is M02 with auth.session_expired (M01 Accept)', async () => {
    const fake = fakeBootClient(expired, online());
    await mount(fake);
    await waitFor(() =>
      expect(current()?.state).toEqual({
        kind: 'signedOut',
        provider: 'keycloak',
        offline: false,
        reason: 'auth.session_expired',
      }),
    );
  });

  it('at a cold start, a stored session auth-js dropped (SIGNED_OUT before getSession answers) is auth.session_expired', async () => {
    // auth-js 2.118's initialize() refreshes the stored session; refused, it removes it, emits SIGNED_OUT and
    // swallows the error, so getSession() then answers no session and no error.
    const fake = fakeBootClient(none, online());
    let release: (answer: SessionAnswer) => void = () => undefined;
    fake.session = () => new Promise((resolve) => (release = resolve));
    await mount(fake);
    fake.session = none;
    await act(() => {
      fake.emit('SIGNED_OUT');
      release(none);
    });
    await waitFor(() =>
      expect(current()?.state).toEqual({
        kind: 'signedOut',
        provider: 'keycloak',
        offline: false,
        reason: 'auth.session_expired',
      }),
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(current()?.state).toMatchObject({ reason: 'auth.session_expired' });
  });

  it('a refresh that found no network keeps the session: offline, it enters on the account_state_cache', async () => {
    const fake = fakeBootClient(refreshNoNetwork, {
      get_public_config: () => Promise.resolve(noNetwork),
      get_my_account_state: () => Promise.resolve(noNetwork),
    });
    const { store } = memoryStore({
      status: 'active',
      onboarded: true,
      driver_attested: false,
      checked_at: '2026-12-02T08:00:00.000Z',
    });
    await mount(fake, store);
    await waitFor(() => expect(current()?.state).toEqual({ kind: 'active', offline: true }));
  });

  it("hands the runner this build's version: below app.min_version is updateRequired", async () => {
    mockBuild.version = '0.9.0';
    const fake = fakeBootClient(present, online(accountRow(), config()));
    await mount(fake);
    await waitFor(() =>
      expect(current()?.state).toEqual({ kind: 'updateRequired', reason: 'version' }),
    );
  });

  it('a build with no version is too old, never let through', async () => {
    mockBuild.version = null;
    const fake = fakeBootClient(present, online());
    await mount(fake);
    await waitFor(() =>
      expect(current()?.state).toEqual({ kind: 'updateRequired', reason: 'version' }),
    );
  });

  it.each([
    ['android', { kind: 'updateRequired', reason: 'version' }],
    ['ios', { kind: 'active', offline: false }],
  ] as const)(
    "hands the runner this device's platform: on %s, its own app.min_version decides",
    async (os, expected) => {
      const platform = jest.replaceProperty(Platform, 'OS', os);
      try {
        const minimum = { 'app.min_version': { android: '2.0.0', ios: '1.0.0' } };
        const fake = fakeBootClient(present, online(accountRow(), config(minimum)));
        await mount(fake);
        await waitFor(() => expect(current()?.state).toEqual(expected));
      } finally {
        platform.restore();
      }
    },
  );

  it('the platform tests leave Platform.OS as they found it, so no later test runs on the wrong one', () => {
    expect(Platform.OS).toBe(presetOS);
  });

  it('a session read that never answers is unreachable after 10 s (M01), not a splash for good', async () => {
    jest.useFakeTimers();
    try {
      const fake = fakeBootClient(present, online());
      fake.session = () => new Promise(() => undefined);
      await mount(fake);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(BOOT_TIMEOUT_MS - 1);
      });
      expect(current()?.state).toBeNull();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(current()?.state).toEqual({ kind: 'unreachable' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('offline, a session read with no answer after 10 s opens on the saved state; a refresh refused later signs out', async () => {
    jest.useFakeTimers();
    try {
      const fake = fakeBootClient(present, online());
      fake.session = () => new Promise(() => undefined);
      setConnection({ offline: true });
      await mount(fake, memoryStore({ status: 'active', onboarded: true }).store);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(BOOT_TIMEOUT_MS);
      });
      expect(current()?.state).toEqual({ kind: 'active', offline: true });
      expect(fake.calls).toEqual([]);
      // Back online, the server refuses the refresh: auth-js drops the session and emits SIGNED_OUT.
      setConnection({ offline: false });
      fake.session = none;
      await act(async () => {
        fake.emit('SIGNED_OUT');
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(current()?.state).toEqual({
        kind: 'signedOut',
        provider: 'keycloak',
        offline: false,
        reason: 'auth.session_expired',
      });
    } finally {
      resetConnection();
      jest.useRealTimers();
    }
  });

  it('offline with no saved state, a session read with no answer is still unreachable', async () => {
    jest.useFakeTimers();
    try {
      const fake = fakeBootClient(present, online());
      fake.session = () => new Promise(() => undefined);
      setConnection({ offline: true });
      await mount(fake);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(BOOT_TIMEOUT_MS);
      });
      expect(current()?.state).toEqual({ kind: 'unreachable' });
    } finally {
      resetConnection();
      jest.useRealTimers();
    }
  });

  it('a session read that throws is unreachable (Try again), not a boot stuck on the splash', async () => {
    const fake = fakeBootClient(present, online());
    fake.session = () => Promise.reject(new Error('storage failed'));
    await mount(fake);
    await waitFor(() => expect(current()?.state).toEqual({ kind: 'unreachable' }));
  });
});

describe('BootProvider: retry (M01 Try again)', () => {
  it('runs the boot again: booting, then the new answer', async () => {
    const fake = fakeBootClient(present, {
      get_public_config: () => Promise.resolve(ok(config())),
      get_my_account_state: () =>
        Promise.resolve({ data: null, error: { message: 'boom' }, status: 500 }),
    });
    await mount(fake);
    await waitFor(() => expect(kind()).toBe('unreachable'));
    fake.answers.get_my_account_state = () => Promise.resolve(ok(accountRow()));
    let release: (answer: SessionAnswer) => void = () => undefined;
    fake.session = () => new Promise((resolve) => (release = resolve));
    await act(() => {
      void current()?.retry();
    });
    expect(current()?.state).toBeNull();
    await act(() => {
      release(present);
    });
    await waitFor(() => expect(current()?.state).toEqual({ kind: 'active', offline: false }));
  });

  it('answers the state its run gave, or null when a newer run superseded it (M06 waits on it, B24)', async () => {
    const fake = fakeBootClient(present, online());
    await mount(fake);
    await waitFor(() => expect(kind()).toBe('active'));
    let answer: Promise<unknown> = Promise.resolve();
    await act(() => {
      answer = current()?.retry() ?? Promise.resolve();
    });
    await expect(answer).resolves.toEqual({ kind: 'active', offline: false });
    let release: (answer: SessionAnswer) => void = () => undefined;
    fake.session = () => new Promise((resolve) => (release = resolve));
    await act(() => {
      answer = current()?.retry() ?? Promise.resolve();
    });
    fake.session = none;
    await act(() => {
      fake.emit('SIGNED_OUT');
    });
    await waitFor(() => expect(kind()).toBe('signedOut'));
    await act(() => {
      release(present);
    });
    await expect(answer).resolves.toBeNull();
    expect(kind()).toBe('signedOut');
  });
});

describe('BootProvider: onAuthStateChange (05 §6.1 "Any time")', () => {
  it('removes the offline cards on any SIGNED_OUT, and the past ones at start (B96)', async () => {
    mockClearCards.mockClear();
    mockPrune.mockClear();
    const fake = fakeBootClient(none, online());
    await mount(fake);
    expect(mockPrune).toHaveBeenCalledTimes(1);
    expect(mockClearCards).not.toHaveBeenCalled();
    await act(() => fake.emit('SIGNED_OUT'));
    expect(mockClearCards).toHaveBeenCalledTimes(1);
  });

  it('SIGNED_OUT runs the boot again and lands on signedOut', async () => {
    const fake = fakeBootClient(present, online());
    await mount(fake);
    await waitFor(() => expect(kind()).toBe('active'));
    fake.session = none;
    await act(() => {
      fake.emit('SIGNED_OUT');
    });
    // A sign-out after the first session read answered is the member's own: no auth.session_expired.
    await waitFor(() =>
      expect(current()?.state).toEqual({
        kind: 'signedOut',
        provider: 'keycloak',
        offline: false,
        reason: null,
      }),
    );
  });

  it('after a cold start that dropped the session, signing in and out again is a plain sign-out', async () => {
    const fake = fakeBootClient(none, online());
    let release: (answer: SessionAnswer) => void = () => undefined;
    fake.session = () => new Promise((resolve) => (release = resolve));
    await mount(fake);
    fake.session = none;
    await act(() => {
      fake.emit('SIGNED_OUT');
      release(none);
    });
    await waitFor(() => expect(current()?.state).toMatchObject({ reason: 'auth.session_expired' }));
    fake.session = present;
    await act(() => {
      fake.emit('SIGNED_IN');
    });
    await waitFor(() => expect(kind()).toBe('active'));
    fake.session = none;
    await act(() => {
      fake.emit('SIGNED_OUT');
    });
    await waitFor(() =>
      expect(current()?.state).toMatchObject({ kind: 'signedOut', reason: null }),
    );
  });

  it('SIGNED_IN runs the boot again: the new session is read and routed', async () => {
    const fake = fakeBootClient(none, online(accountRow({ onboarded: false, onboarded_at: null })));
    await mount(fake);
    await waitFor(() => expect(kind()).toBe('signedOut'));
    fake.session = present;
    await act(() => {
      fake.emit('SIGNED_IN');
    });
    await waitFor(() =>
      expect(current()?.state).toEqual({ kind: 'needsOnboarding', offline: false }),
    );
  });

  it('the other events (INITIAL_SESSION, TOKEN_REFRESHED, USER_UPDATED) do not run it again', async () => {
    const fake = fakeBootClient(present, online());
    await mount(fake);
    await waitFor(() => expect(kind()).toBe('active'));
    const reads = fake.sessionReads;
    await act(() => {
      fake.emit('INITIAL_SESSION');
      fake.emit('TOKEN_REFRESHED');
      fake.emit('USER_UPDATED');
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(fake.sessionReads).toBe(reads);
  });

  it('subscribes once and unsubscribes on unmount', async () => {
    const fake = fakeBootClient(present, online());
    const view = await mount(fake);
    await waitFor(() => expect(kind()).toBe('active'));
    expect(fake.subscribers).toBe(1);
    await view.unmount();
    expect(fake.unsubscribed).toBe(1);
  });
});

describe('BootProvider: a run that a newer run superseded is dropped', () => {
  it('a slow first run that lands after a SIGNED_OUT run does not overwrite it', async () => {
    const fake = fakeBootClient(present, online());
    let releaseFirst: (answer: SessionAnswer) => void = () => undefined;
    fake.session = () => new Promise((resolve) => (releaseFirst = resolve));
    await mount(fake);
    expect(current()?.state).toBeNull();
    fake.session = none;
    await act(() => {
      fake.emit('SIGNED_OUT');
    });
    await waitFor(() => expect(kind()).toBe('signedOut'));
    await act(() => {
      releaseFirst(present);
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(kind()).toBe('signedOut');
  });
});

describe('BootProvider: a quiet recheck (05 §8, account.changed)', () => {
  it('that cannot reach the server does not drop a SIGNED_OUT run still under way', async () => {
    const fake = fakeBootClient(present, online());
    await mount(fake);
    await waitFor(() => expect(kind()).toBe('active'));
    let release: (answer: SessionAnswer) => void = () => undefined;
    fake.session = () => new Promise((resolve) => (release = resolve));
    await act(() => {
      fake.emit('SIGNED_OUT');
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    fake.session = none;
    fake.answers.get_public_config = () =>
      Promise.resolve({ data: null, error: { message: 'boom' }, status: 500 });
    await act(async () => {
      current()?.recheck();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    fake.answers.get_public_config = () => Promise.resolve(ok(config()));
    await act(() => {
      release(none);
    });
    await waitFor(() => expect(kind()).toBe('signedOut'));
  });
});

describe("BootProvider with the app's own client (auth-js 2.118, 05 §7.1's options)", () => {
  it('at a cold start, a stored session whose refresh the server refuses lands on M02 with auth.session_expired (M01 Accept)', async () => {
    const { createSupabase } = jest.requireActual<typeof SupabaseModule>('../../../lib/supabase');
    const env = {
      supabaseUrl: 'http://api.cousj.test',
      supabasePublishableKey: 'sb_publishable_0000000000000000',
    };
    // The key the app pins for the stored session (SESSION_STORAGE_KEY, lib/supabase.ts; B08b); checked below, so another key fails rather than passes.
    const key = 'sb-cousj-auth-token';
    const now = Math.floor(Date.now() / 1000);
    const stored = new Map<string, string>([
      [
        key,
        JSON.stringify({
          access_token: 'fake-access-token',
          refresh_token: 'fake-refresh-token',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: now - 600,
          user: { id: '00000000-0000-0000-0000-000000000001' },
        }),
      ],
    ]);
    const storage = {
      getItem: (k: string) => Promise.resolve(stored.get(k) ?? null),
      setItem: (k: string, v: string) => Promise.resolve(void stored.set(k, v)),
      removeItem: (k: string) => Promise.resolve(void stored.delete(k)),
    };
    const json = (body: unknown, status: number) =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
      );
    const stub = (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/auth/v1/token'))
        return json(
          {
            code: 400,
            error_code: 'refresh_token_not_found',
            msg: 'Invalid Refresh Token: Refresh Token Not Found',
          },
          400,
        );
      if (url.includes('/rest/v1/rpc/get_public_config')) return json(config(), 200);
      return Promise.reject(new TypeError('Network request failed'));
    };
    let made: ReturnType<typeof createSupabase> | undefined;
    mockMakeClient = () => (made = createSupabase(env, { storage, fetch: stub }));
    try {
      await render(
        <BootProvider cache={memoryStore().store}>
          <Probe />
        </BootProvider>,
      );
      expect((made?.auth as unknown as { storageKey: string } | undefined)?.storageKey).toBe(key);
      await waitFor(() =>
        expect(current()?.state).toEqual({
          kind: 'signedOut',
          provider: 'keycloak',
          offline: false,
          reason: 'auth.session_expired',
        }),
      );
      expect(stored.has(key)).toBe(false);
    } finally {
      await made?.auth.stopAutoRefresh();
    }
  });
});

describe("BootProvider with the app's own client while it runs (auth-js 2.118)", () => {
  const { createSupabase } = jest.requireActual<typeof SupabaseModule>('../../../lib/supabase');
  const key = 'sb-cousj-auth-token';
  const json = (body: unknown, status: number) =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );

  /** The app's client over an in-memory storage that holds one fictitious session, and a fetch stub. */
  function appClient(expiresAt: number, routes: Record<string, () => Promise<Response>>) {
    const stored = new Map<string, string>([
      [
        key,
        JSON.stringify({
          access_token: 'fake-access-token',
          refresh_token: 'fake-refresh-token',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: expiresAt,
          user: { id: '00000000-0000-0000-0000-000000000001' },
        }),
      ],
    ]);
    const storage = {
      getItem: (k: string) => Promise.resolve(stored.get(k) ?? null),
      setItem: (k: string, v: string) => Promise.resolve(void stored.set(k, v)),
      removeItem: (k: string) => Promise.resolve(void stored.delete(k)),
    };
    const fetched: string[] = [];
    const stub = (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      fetched.push(url.pathname);
      const route = routes[url.pathname];
      return route === undefined
        ? Promise.reject(new TypeError('Network request failed'))
        : route();
    };
    let made: ReturnType<typeof createSupabase> | undefined;
    mockMakeClient = () =>
      (made = createSupabase(
        {
          supabaseUrl: 'http://api.cousj.test',
          supabasePublishableKey: 'sb_publishable_0000000000000000',
        },
        { storage, fetch: stub },
      ));
    return { stored, fetched, stop: async () => made?.auth.stopAutoRefresh() };
  }

  const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

  it('a refresh the server refuses on Try again lands on M02 with auth.session_expired (05 §4.4 "refresh failed")', async () => {
    const now = Math.floor(Date.now() / 1000);
    const app = appClient(now + 3600, {
      '/rest/v1/rpc/get_public_config': () => json(config(), 200),
      '/rest/v1/rpc/get_my_account_state': () => json({ message: 'boom' }, 500),
      '/auth/v1/token': () =>
        json(
          {
            code: 400,
            error_code: 'refresh_token_not_found',
            msg: 'Invalid Refresh Token: Refresh Token Not Found',
          },
          400,
        ),
    });
    try {
      await render(
        <BootProvider cache={memoryStore().store}>
          <Probe />
        </BootProvider>,
      );
      await waitFor(() => expect(kind()).toBe('unreachable'));
      // Time passes on M01's "can't reach" page: the stored access token has now expired.
      const session = JSON.parse(app.stored.get(key) ?? '{}') as Record<string, unknown>;
      app.stored.set(key, JSON.stringify({ ...session, expires_at: now - 600 }));
      await act(() => {
        void current()?.retry();
      });
      await waitFor(() => expect(app.fetched).toContain('/auth/v1/token'));
      await settle();
      expect(current()?.state).toEqual({
        kind: 'signedOut',
        provider: 'keycloak',
        offline: false,
        reason: 'auth.session_expired',
      });
      expect(app.stored.has(key)).toBe(false);
    } finally {
      await app.stop();
    }
  });

  it("a cold start with a valid stored session runs the boot once: auth-js's replayed SIGNED_IN is not a new sign-in", async () => {
    const app = appClient(Math.floor(Date.now() / 1000) + 3600, {
      '/rest/v1/rpc/get_public_config': () => json(config(), 200),
      '/rest/v1/rpc/get_my_account_state': () => json(accountRow(), 200),
    });
    try {
      await render(
        <BootProvider cache={memoryStore().store}>
          <Probe />
        </BootProvider>,
      );
      await waitFor(() => expect(current()?.state).toEqual({ kind: 'active', offline: false }));
      await settle();
      expect([...app.fetched].sort()).toEqual([
        '/rest/v1/rpc/get_my_account_state',
        '/rest/v1/rpc/get_public_config',
      ]);
    } finally {
      await app.stop();
    }
  });
});

describe('useBoot', () => {
  it('outside BootProvider is a mistake, said at once', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(render(<Probe />)).rejects.toThrow('useBoot must be used inside BootProvider');
    errors.mockRestore();
  });
});
