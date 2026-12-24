// 05 §9.1's 15 s limit on the code exchange, with the real client: once an exchange is given up, its late
// answer stores nothing, so it can never take the place of a newer session (a shared phone).
import type * as SecureStoreFakesModule from '../test/secure-store-fakes';
import { digest, getRandomValues } from 'expo-crypto';
import { webcrypto } from 'node:crypto';
import { completeCallback } from '../features/auth/sign-in';
import { EXCHANGE_TIMEOUT_MS } from './exchange-limit';
import { LargeSecureStore } from './large-secure-store';
import { createSupabase, installWebCrypto } from './supabase';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: jest.fn(),
  getRandomValues: jest.fn(),
}));

const env = {
  supabaseUrl: 'http://api.127.0.0.1.sslip.io:54321',
  supabasePublishableKey: 'sb_publishable_0000000000000000',
};

const answerFor = (member: string) =>
  new Response(
    JSON.stringify({
      access_token: `fictitious-access-${member}`,
      refresh_token: `fictitious-refresh-${member}`,
      token_type: 'bearer',
      expires_in: 3600,
      user: { id: member, aud: 'authenticated' },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

function client() {
  (digest as jest.Mock).mockImplementation((_name: string, data: BufferSource) =>
    webcrypto.subtle.digest('SHA-256', data),
  );
  (getRandomValues as jest.Mock).mockImplementation((array: Uint8Array) =>
    webcrypto.getRandomValues(array),
  );
  installWebCrypto(globalThis);
  const held: { resolve: (response: Response) => void; signal: AbortSignal | null | undefined }[] =
    [];
  const fetch = jest.fn(
    (_input: unknown, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        held.push({ resolve, signal: init?.signal });
        init?.signal?.addEventListener('abort', () => reject(new TypeError('Aborted')));
      }),
  );
  const { secureStoreFakes } = jest.requireActual<typeof SecureStoreFakesModule>(
    '../test/secure-store-fakes',
  );
  const supabase = createSupabase(env, {
    storage: new LargeSecureStore(secureStoreFakes()),
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
  const exchange = async (code: string) => {
    await supabase.auth.signInWithOAuth({
      provider: 'keycloak',
      options: { skipBrowserRedirect: true },
    });
    const before = held.length;
    const done = supabase.auth.exchangeCodeForSession(code);
    while (held.length === before) await jest.advanceTimersByTimeAsync(1);
    const request = held[before];
    if (request === undefined) throw new Error('no request');
    return { done, request };
  };
  return { supabase, exchange, held };
}

const member = async (supabase: ReturnType<typeof client>['supabase']) =>
  (await supabase.auth.getSession()).data.session?.user.id ?? null;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('the code exchange’s time limit', () => {
  it('fails after 15 s, and the late answer signs nobody in', async () => {
    const { supabase, exchange } = client();
    const first = await exchange('code-a');
    await jest.advanceTimersByTimeAsync(EXCHANGE_TIMEOUT_MS);
    expect((await first.done).error).not.toBeNull();
    first.request.resolve(answerFor('member-a'));
    await jest.advanceTimersByTimeAsync(100);
    expect(await member(supabase)).toBeNull();
  });

  it('never lets an older exchange replace a newer session', async () => {
    const { supabase, exchange } = client();
    const first = await exchange('code-a');
    const second = await exchange('code-b');
    second.request.resolve(answerFor('member-b'));
    expect((await second.done).error).toBeNull();
    first.request.resolve(answerFor('member-a'));
    await jest.advanceTimersByTimeAsync(100);
    expect((await first.done).error).not.toBeNull();
    expect(await member(supabase)).toBe('member-b');
  });

  it('counts the 15 s from the page’s start, not from the request’s', async () => {
    const { supabase, held } = client();
    await supabase.auth.signInWithOAuth({
      provider: 'keycloak',
      options: { skipBrowserRedirect: true },
    });
    const read = supabase.auth.getSession.bind(supabase.auth);
    jest.spyOn(supabase.auth, 'getSession').mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10_000));
      return read();
    });
    const done = completeCallback(
      supabase.auth,
      'cousj-dev://auth/callback?code=6f0c1d2e-0000-4000-8000-00000000c0de',
    );
    await jest.advanceTimersByTimeAsync(EXCHANGE_TIMEOUT_MS);
    await expect(done).resolves.toEqual({ kind: 'failed', error: { code: 'timeout' } });
    expect(held).toHaveLength(1);
    held[0]?.resolve(answerFor('member-a'));
    await jest.advanceTimersByTimeAsync(100);
    expect(await member(supabase)).toBeNull();
  });
});
