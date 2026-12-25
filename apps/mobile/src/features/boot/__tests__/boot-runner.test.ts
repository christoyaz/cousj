// The boot runner (05 §6.1, M01, §9.1; B24, carried from B11c): with a session it reads get_public_config()
// and get_my_account_state() under the 10 s limit, keeps the account state in the account_state_cache, and
// feeds decideBoot. Offline (the device says so, or the read finds no network) it routes on the cache; a
// server that does not answer in 10 s, or a blocked answer, is "We can't reach CoUSJ" (not offline).
import type { CacheStore } from '../account-cache';
import { runBoot, type BootClient } from '../boot-runner';
import { BOOT_TIMEOUT_MS } from '../public-config';

// AsyncStorage's own Jest stand-in (its native module is absent under Jest), as the other storage suites do.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

type Answer = { data: unknown; error: unknown; status: number };
type Name = 'get_public_config' | 'get_my_account_state';

const config = {
  'auth.provider': 'keycloak',
  'app.min_version': { android: '1.0.0', ios: '1.0.0' },
  'app.maintenance': false,
  'app.environment_label': '',
  'map.tiles_url': '',
};

const accountRow = (overrides: Record<string, unknown> = {}) => ({
  status: 'active',
  suspended_until: null,
  status_changed_at: '2026-11-20T10:00:00+02:00',
  onboarded: true,
  onboarded_at: '2026-11-20T10:00:00+02:00',
  age_confirmed: true,
  documents_awaiting: [],
  driver_attested: false,
  locale: 'en',
  accept_invites: true,
  deletion_requested_at: null,
  ...overrides,
});

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
// postgrest-js's answer when the fetch itself fails: status 0 and the error's message.
const noNetwork: Answer = {
  data: null,
  error: { message: 'TypeError: Network request failed' },
  status: 0,
};

function fakeClient(answers: Partial<Record<Name, (signal: AbortSignal) => Promise<Answer>>>) {
  const calls: { name: string; signal: AbortSignal }[] = [];
  const client: BootClient = {
    rpc: (name: string) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, signal });
        const answer = answers[name as Name];
        return answer === undefined
          ? Promise.reject(new Error(`unexpected ${name}`))
          : answer(signal);
      },
    }),
  };
  return { client, calls };
}

function memoryStore(initial?: Record<string, unknown>) {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set('account_state_cache', JSON.stringify(initial));
  const store: CacheStore = {
    getItem: (key) => Promise.resolve(map.get(key) ?? null),
    setItem: (key, value) => {
      map.set(key, value);
      return Promise.resolve();
    },
    removeItem: (key) => {
      map.delete(key);
      return Promise.resolve();
    },
  };
  return { map, store };
}

const cached = {
  status: 'active',
  onboarded: true,
  driver_attested: false,
  checked_at: '2026-12-01T06:00:00.000Z',
};
const now = () => new Date('2026-12-02T06:30:00.000Z');
const build = { platform: 'android', version: '1.0.0' } as const;

describe('runBoot (05 §6.1)', () => {
  it('reads both calls with a session under one 10 s signal each, routes on the answer and keeps it in the cache', async () => {
    const { client, calls } = fakeClient({
      get_public_config: () => Promise.resolve(ok(config)),
      get_my_account_state: () => Promise.resolve(ok(accountRow({ driver_attested: true }))),
    });
    const { map, store } = memoryStore();
    const state = await runBoot({
      client,
      session: 'present',
      online: true,
      build,
      cache: store,
      now,
    });
    expect(state).toEqual({ kind: 'active', offline: false });
    expect(calls.map((call) => call.name).sort()).toEqual([
      'get_my_account_state',
      'get_public_config',
    ]);
    for (const call of calls) expect(call.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(map.get('account_state_cache') ?? '')).toEqual({
      status: 'active',
      onboarded: true,
      driver_attested: true,
      checked_at: '2026-12-02T06:30:00.000Z',
    });
  });

  it('routes a suspended member to M09 and a member without a finished first run to onboarding', async () => {
    const run = (row: Record<string, unknown>) =>
      runBoot({
        client: fakeClient({
          get_public_config: () => Promise.resolve(ok(config)),
          get_my_account_state: () => Promise.resolve(ok(accountRow(row))),
        }).client,
        session: 'present',
        online: true,
        build,
        cache: memoryStore().store,
        now,
      });
    expect(
      await run({ status: 'suspended', suspended_until: '2026-12-09T08:00:00+02:00' }),
    ).toEqual({ kind: 'restricted', status: 'suspended' });
    expect(await run({ onboarded: false, onboarded_at: null })).toEqual({
      kind: 'needsOnboarding',
      offline: false,
    });
  });

  it.each([
    ['none', true],
    ['none', false],
    ['expired', true],
  ] as const)(
    'removes the cached account state when the session is %s (online: %s)',
    async (session, online) => {
      const { map, store } = memoryStore(cached);
      const { client } = fakeClient({ get_public_config: () => Promise.resolve(ok(config)) });
      await runBoot({ client, session, online, build, cache: store, now });
      expect(map.has('account_state_cache')).toBe(false);

      const next = fakeClient({
        get_public_config: () => Promise.resolve(ok(config)),
        get_my_account_state: () => Promise.resolve(noNetwork),
      });
      expect(
        await runBoot({
          client: next.client,
          session: 'present',
          online: true,
          build,
          cache: store,
          now,
        }),
      ).toEqual({ kind: 'unreachable' });
    },
  );

  it('keeps nothing from a read that was still out when the session ended', async () => {
    const { map, store } = memoryStore();
    let answer: (value: Answer) => void = () => undefined;
    const slow = fakeClient({
      get_public_config: () => Promise.resolve(ok(config)),
      get_my_account_state: () =>
        new Promise<Answer>((resolve) => {
          answer = resolve;
        }),
    });
    const older = runBoot({
      client: slow.client,
      session: 'present',
      online: true,
      build,
      cache: store,
      now,
    });
    const { client } = fakeClient({ get_public_config: () => Promise.resolve(ok(config)) });
    await runBoot({ client, session: 'none', online: true, build, cache: store, now });
    answer(ok(accountRow()));
    await older;
    expect(map.has('account_state_cache')).toBe(false);
  });

  it('keeps no date of a scheduled deletion from a read that was still out when the session ended', async () => {
    const { map, store } = memoryStore();
    let answer: (value: Answer) => void = () => undefined;
    const slow = fakeClient({
      get_public_config: () => Promise.resolve(ok(config)),
      get_my_account_state: () =>
        new Promise<Answer>((resolve) => {
          answer = resolve;
        }),
    });
    const older = runBoot({
      client: slow.client,
      session: 'present',
      online: true,
      build,
      cache: store,
      now,
    });
    const { client } = fakeClient({ get_public_config: () => Promise.resolve(ok(config)) });
    await runBoot({ client, session: 'none', online: true, build, cache: store, now });
    answer(ok(accountRow({ deletion_due_at: '2027-01-03T09:00:00+00:00' })));
    await older;
    expect(map.size).toBe(0);
  });

  it('enters the app offline from the cache when the read finds no network', async () => {
    const { client } = fakeClient({
      get_public_config: () => Promise.resolve(noNetwork),
      get_my_account_state: () => Promise.resolve(noNetwork),
    });
    const { map, store } = memoryStore(cached);
    const state = await runBoot({
      client,
      session: 'present',
      online: true,
      build,
      cache: store,
      now,
    });
    expect(state).toEqual({ kind: 'active', offline: true });
    expect(JSON.parse(map.get('account_state_cache') ?? '')).toEqual(cached);
  });

  it('shows Try again when the read finds no network and nothing is cached', async () => {
    const { client } = fakeClient({
      get_public_config: () => Promise.resolve(noNetwork),
      get_my_account_state: () => Promise.resolve(noNetwork),
    });
    expect(
      await runBoot({
        client,
        session: 'present',
        online: true,
        build,
        cache: memoryStore().store,
        now,
      }),
    ).toEqual({ kind: 'unreachable' });
  });

  it('uses the cache without calling the server when the device is offline', async () => {
    const { client, calls } = fakeClient({});
    const { store } = memoryStore({ ...cached, status: 'banned' });
    expect(
      await runBoot({ client, session: 'present', online: false, build, cache: store, now }),
    ).toEqual({ kind: 'restricted', status: 'banned' });
    expect(
      await runBoot({ client, session: 'none', online: false, build, cache: store, now }),
    ).toEqual({ kind: 'signedOut', provider: null, offline: true, reason: null });
    expect(calls).toEqual([]);
  });

  it('is unreachable, not offline, when the server does not answer in 10 s, even with a cache', async () => {
    jest.useFakeTimers();
    try {
      // postgrest-js resolves an aborted fetch with status 0, as it resolves a failed one.
      const silent = (signal: AbortSignal) =>
        new Promise<Answer>((resolve) => {
          signal.addEventListener('abort', () =>
            resolve({ data: null, error: { message: 'AbortError: Aborted' }, status: 0 }),
          );
        });
      const { client, calls } = fakeClient({
        get_public_config: silent,
        get_my_account_state: silent,
      });
      const { map, store } = memoryStore(cached);
      const pending = runBoot({
        client,
        session: 'present',
        online: true,
        build,
        cache: store,
        now,
      });
      await jest.advanceTimersByTimeAsync(BOOT_TIMEOUT_MS);
      expect(await pending).toEqual({ kind: 'unreachable' });
      expect(calls.every((call) => call.signal.aborted)).toBe(true);
      expect(JSON.parse(map.get('account_state_cache') ?? '')).toEqual(cached);
    } finally {
      jest.useRealTimers();
    }
  });

  it('is unreachable on a blocked answer or a server error, and keeps the cache as it was', async () => {
    for (const answer of [
      { data: null, error: { code: 'edge_blocked', support_id: 'A1-2' }, status: 403 },
      {
        data: null,
        error: { code: 'P0001', message: 'account_inactive', details: null, hint: null },
        status: 400,
      },
      ok({ status: 'active' }),
    ]) {
      const { client } = fakeClient({
        get_public_config: () => Promise.resolve(ok(config)),
        get_my_account_state: () => Promise.resolve(answer),
      });
      const { map, store } = memoryStore(cached);
      expect(
        await runBoot({ client, session: 'present', online: true, build, cache: store, now }),
      ).toEqual({ kind: 'unreachable' });
      expect(JSON.parse(map.get('account_state_cache') ?? '')).toEqual(cached);
    }
  });

  it('is unreachable when the account read rejects (a client set to throw)', async () => {
    const { client } = fakeClient({
      get_public_config: () => Promise.resolve(ok(config)),
      get_my_account_state: () => Promise.reject(new Error('thrown')),
    });
    expect(
      await runBoot({
        client,
        session: 'present',
        online: true,
        build,
        cache: memoryStore(cached).store,
        now,
      }),
    ).toEqual({ kind: 'unreachable' });
  });

  it('reads only get_public_config() without a session', async () => {
    for (const session of ['none', 'expired'] as const) {
      const { client, calls } = fakeClient({
        get_public_config: () => Promise.resolve(ok(config)),
      });
      expect(
        await runBoot({ client, session, online: true, build, cache: memoryStore().store, now }),
      ).toEqual({
        kind: 'signedOut',
        provider: 'keycloak',
        offline: false,
        reason: session === 'expired' ? 'auth.session_expired' : null,
      });
      expect(calls.map((call) => call.name)).toEqual(['get_public_config']);
    }
  });

  // M01: "offline without a session → M02 with S-OFF (sign-in disabled, reason shown)", even when the
  // device has not said so: the config read itself finds no network.
  it('lands on sign-in offline when the config read finds no network without a session', async () => {
    for (const session of ['none', 'expired'] as const) {
      const { client, calls } = fakeClient({
        get_public_config: () => Promise.resolve(noNetwork),
      });
      expect(
        await runBoot({ client, session, online: true, build, cache: memoryStore().store, now }),
      ).toEqual({
        kind: 'signedOut',
        provider: null,
        offline: true,
        reason: session === 'expired' ? 'auth.session_expired' : null,
      });
      expect(calls.map((call) => call.name)).toEqual(['get_public_config']);
    }
  });

  it('is unreachable, not offline, without a session when the config read times out, is blocked or fails', async () => {
    jest.useFakeTimers();
    try {
      const silent = (signal: AbortSignal) =>
        new Promise<Answer>((resolve) => {
          signal.addEventListener('abort', () =>
            resolve({ data: null, error: { message: 'AbortError: Aborted' }, status: 0 }),
          );
        });
      const pending = runBoot({
        client: fakeClient({ get_public_config: silent }).client,
        session: 'none',
        online: true,
        build,
        cache: memoryStore().store,
        now,
      });
      await jest.advanceTimersByTimeAsync(BOOT_TIMEOUT_MS);
      expect(await pending).toEqual({ kind: 'unreachable' });
    } finally {
      jest.useRealTimers();
    }
    for (const answer of [
      Promise.resolve({
        data: null,
        error: { code: 'edge_blocked', support_id: 'A1-2' },
        status: 403,
      }),
      Promise.resolve({ data: null, error: { message: 'x' }, status: 500 }),
      Promise.resolve(ok({ a: 1 })),
      Promise.reject(new Error('thrown')),
    ]) {
      // A rejected promise made up front is handled by the run; this stops an unhandled-rejection warning.
      answer.catch(() => undefined);
      expect(
        await runBoot({
          client: fakeClient({ get_public_config: () => answer }).client,
          session: 'none',
          online: true,
          build,
          cache: memoryStore().store,
          now,
        }),
      ).toEqual({ kind: 'unreachable' });
    }
  });

  it('still routes when the cache cannot be written', async () => {
    const { client } = fakeClient({
      get_public_config: () => Promise.resolve(ok(config)),
      get_my_account_state: () => Promise.resolve(ok(accountRow())),
    });
    const broken: CacheStore = {
      getItem: () => Promise.reject(new Error('disk')),
      setItem: () => Promise.reject(new Error('disk')),
      removeItem: () => Promise.reject(new Error('disk')),
    };
    expect(
      await runBoot({ client, session: 'present', online: true, build, cache: broken, now }),
    ).toEqual({ kind: 'active', offline: false });
  });

  it("routes a scheduled deletion to its page with the server's date, online and then offline from the cache (B43)", async () => {
    const due = '2027-01-03T09:00:00+00:00';
    const online = fakeClient({
      get_public_config: () => Promise.resolve(ok(config)),
      get_my_account_state: () =>
        Promise.resolve(
          ok(
            accountRow({
              deletion_requested_at: '2026-12-24T09:00:00+00:00',
              deletion_due_at: due,
            }),
          ),
        ),
    });
    const { map, store } = memoryStore();
    expect(
      await runBoot({
        client: online.client,
        session: 'present',
        online: true,
        build,
        cache: store,
        now,
      }),
    ).toEqual({ kind: 'deletionScheduled', dueAt: due, offline: false });
    expect(map.get('account_deletion_due')).toBe(due);
    const offline = fakeClient({
      get_public_config: () => Promise.resolve(noNetwork),
      get_my_account_state: () => Promise.resolve(noNetwork),
    });
    expect(
      await runBoot({
        client: offline.client,
        session: 'present',
        online: true,
        build,
        cache: store,
        now,
      }),
    ).toEqual({ kind: 'deletionScheduled', dueAt: due, offline: true });
  });
});
