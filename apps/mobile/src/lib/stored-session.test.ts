// Issue #217: before the storage key was pinned (#210), supabase-js kept the session under its default key,
// named from the server's host. A development phone signed in then still holds it: the start removes it.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LargeSecureStore } from './large-secure-store';
import { removeOldDefaultSession } from './stored-session';
import { getSupabase, SESSION_STORAGE_KEY } from './supabase';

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
    supabaseUrl: 'http://api.192-0-2-10.sslip.io:54321',
    supabasePublishableKey: 'sb_publishable_fictitious',
  }),
}));

const OLD = 'sb-api-auth-token';
const OLD_KEYS = [OLD, `${OLD}-user`, `${OLD}-code-verifier`, `${OLD}-flows-code-verifier`];

describe('the session stored under the old default key (#217)', () => {
  it('is removed when the app makes its client, with its user and verifiers; the pinned one stays', async () => {
    for (const key of [...OLD_KEYS, SESSION_STORAGE_KEY])
      await AsyncStorage.setItem(key, 'fictitious');

    getSupabase();
    for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));

    const kept = await AsyncStorage.getAllKeys();
    expect(OLD_KEYS.filter((key) => kept.includes(key))).toEqual([]);
    expect(kept).toContain(SESSION_STORAGE_KEY);
  });

  // A server whose host starts with "cousj" had the pinned name as its default: that is the live session.
  it('never removes the pinned key', async () => {
    await AsyncStorage.setItem(SESSION_STORAGE_KEY, 'kept');
    await removeOldDefaultSession(new LargeSecureStore(), 'https://cousj.example.test');
    expect(await AsyncStorage.getItem(SESSION_STORAGE_KEY)).toBe('kept');
  });
});
