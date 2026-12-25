// The account_state_cache (05 §7.6, §9.1): the last account state the server gave, on the device, so a cold
// start offline with a session can still enter the app. It holds only 05 §7.6's four fields, never the rest
// of get_my_account_state()'s answer (no locale, no dates of a suspension or a deletion request).
import type { AccountState } from '@cousj/api-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ACCOUNT_STATE_CACHE_KEY,
  clearAccountStateCache,
  readAccountStateCache,
  writeAccountStateCache,
  type CacheStore,
} from '../account-cache';

// AsyncStorage's own Jest stand-in (its native module is absent under Jest), as the other storage suites do.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

function memoryStore() {
  const map = new Map<string, string>();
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

const failing: CacheStore = {
  getItem: () => Promise.reject(new Error('disk')),
  setItem: () => Promise.reject(new Error('disk')),
  removeItem: () => Promise.reject(new Error('disk')),
};

const state: AccountState = {
  status: 'suspended',
  suspendedUntil: '2026-12-09T08:00:00+02:00',
  reasonCode: null,
  statusChangedAt: '2026-12-02T08:00:00+02:00',
  onboarded: true,
  onboardedAt: '2026-11-20T10:00:00+02:00',
  ageConfirmed: true,
  documentsAwaiting: [],
  driverAttested: true,
  locale: 'en',
  acceptInvites: true,
  deletionRequestedAt: null,
};

const now = new Date('2026-12-02T06:30:00.000Z');

describe('the account_state_cache (05 §7.6)', () => {
  it("is stored under 05 §7.6's key with its four fields and nothing else", async () => {
    const { map, store } = memoryStore();
    await writeAccountStateCache(state, now, store);
    expect(ACCOUNT_STATE_CACHE_KEY).toBe('account_state_cache');
    expect([...map.keys()]).toEqual(['account_state_cache']);
    expect(JSON.parse(map.get('account_state_cache') ?? '')).toEqual({
      status: 'suspended',
      onboarded: true,
      driver_attested: true,
      checked_at: '2026-12-02T06:30:00.000Z',
    });
  });

  it('reads back the account snapshot the boot needs', async () => {
    const { store } = memoryStore();
    await writeAccountStateCache({ ...state, status: 'active', onboarded: false }, now, store);
    expect(await readAccountStateCache(store)).toEqual({ status: 'active', onboarded: false });
  });

  it('reads null when nothing is stored, or when what is stored is not the cache', async () => {
    const { map, store } = memoryStore();
    expect(await readAccountStateCache(store)).toBeNull();
    for (const stored of [
      'not json',
      'null',
      '[]',
      '{"status":"deleted","onboarded":true}',
      '{"status":"active","onboarded":"yes"}',
      '{"onboarded":true}',
    ]) {
      map.set(ACCOUNT_STATE_CACHE_KEY, stored);
      expect(await readAccountStateCache(store)).toBeNull();
    }
  });

  it('is removed by clearAccountStateCache (sign-out, 05 §6.1 step 5)', async () => {
    const { map, store } = memoryStore();
    await writeAccountStateCache(state, now, store);
    await clearAccountStateCache(store);
    expect(map.size).toBe(0);
    expect(await readAccountStateCache(store)).toBeNull();
  });

  it('uses AsyncStorage when no store is given', async () => {
    await writeAccountStateCache(state, now);
    expect(await AsyncStorage.getItem(ACCOUNT_STATE_CACHE_KEY)).not.toBeNull();
    expect(await readAccountStateCache()).toEqual({ status: 'suspended', onboarded: true });
    await clearAccountStateCache();
    expect(await AsyncStorage.getItem(ACCOUNT_STATE_CACHE_KEY)).toBeNull();
  });

  it('never throws when the storage fails: a read is null, a write or a clear is skipped', async () => {
    expect(await readAccountStateCache(failing)).toBeNull();
    await expect(writeAccountStateCache(state, now, failing)).resolves.toBeUndefined();
    await expect(clearAccountStateCache(failing)).resolves.toBeUndefined();
  });

  describe('the date of a scheduled deletion (B43; 03 §3.18)', () => {
    const DUE_KEY = 'account_deletion_due';
    const due = '2027-01-03T09:00:00+00:00';

    it("is kept apart from 05 §7.6's four fields, and read back offline", async () => {
      const { map, store } = memoryStore();
      await writeAccountStateCache({ ...state, deletionDueAt: due }, now, store);
      expect(map.get(DUE_KEY)).toBe(due);
      expect(JSON.parse(map.get(ACCOUNT_STATE_CACHE_KEY) ?? '{}')).not.toHaveProperty(
        'deletion_due_at',
      );
      expect(await readAccountStateCache(store)).toEqual({
        status: 'suspended',
        onboarded: true,
        deletionDueAt: due,
      });
    });

    it('is removed by the next answer that has none, and by sign-out', async () => {
      const { map, store } = memoryStore();
      await writeAccountStateCache({ ...state, deletionDueAt: due }, now, store);
      await writeAccountStateCache(state, now, store);
      expect(map.has(DUE_KEY)).toBe(false);
      await writeAccountStateCache({ ...state, deletionDueAt: due }, now, store);
      await clearAccountStateCache(store);
      expect(map.size).toBe(0);
    });

    it('is written before the status, so a failed second write never leaves a stale page offline', async () => {
      const { map, store } = memoryStore();
      await writeAccountStateCache({ ...state, deletionDueAt: due }, now, store);
      // The member was scheduled; the next answer says not: the date goes first, then the status is rewritten.
      const order: string[] = [];
      const spy: typeof store = {
        getItem: (key) => store.getItem(key),
        setItem: (key, value) => {
          order.push(`set:${key}`);
          return store.setItem(key, value);
        },
        removeItem: (key) => {
          order.push(`remove:${key}`);
          return store.removeItem(key);
        },
      };
      await writeAccountStateCache(state, now, spy);
      expect(order).toEqual([`remove:${DUE_KEY}`, `set:${ACCOUNT_STATE_CACHE_KEY}`]);
      expect(map.has(DUE_KEY)).toBe(false);
    });

    it('ignores a stored value that is not a date', async () => {
      const { map, store } = memoryStore();
      await writeAccountStateCache(state, now, store);
      map.set(DUE_KEY, 'tomorrow');
      expect(await readAccountStateCache(store)).toEqual({ status: 'suspended', onboarded: true });
    });
  });
});
