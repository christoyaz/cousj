// The app's one Supabase client (05 §7.1, §6.1 step 1; 08 §5.4, §5.7): PKCE, LargeSecureStore, no session in
// the URL (T-AUTH-UNIT-01), the token refresh tied to the app being in front, and the Web Crypto that
// supabase-js needs for an S256 PKCE challenge on a phone, where Hermes has none.
import type * as SecureStoreFakesModule from '../test/secure-store-fakes';
import type * as NodeCryptoModule from 'node:crypto';
import type * as SignInModule from '../features/auth/sign-in';
import type * as LargeSecureStoreModule from './large-secure-store';
import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';
import { readPublicConfig } from '../features/boot/public-config';
import { LargeSecureStore } from './large-secure-store';
import {
  authOptions,
  bindAutoRefresh,
  createSupabase,
  getApiUrl,
  getSupabase,
  installWebCrypto,
} from './supabase';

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
  getEnv: jest.fn(() => ({
    supabaseUrl: 'http://api.127.0.0.1.sslip.io:54321',
    supabasePublishableKey: 'sb_publishable_0000000000000000',
  })),
}));

const env = {
  supabaseUrl: 'http://api.127.0.0.1.sslip.io:54321',
  supabasePublishableKey: 'sb_publishable_0000000000000000',
};

describe('authOptions (T-AUTH-UNIT-01; 05 §7.1)', () => {
  it('uses PKCE, persists the session in the store it is given and never reads one from a URL', () => {
    const storage = new LargeSecureStore();
    expect(authOptions(storage)).toEqual({
      flowType: 'pkce',
      storage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    });
  });
});

describe('createSupabase', () => {
  it('builds a client on the configured URL whose auth uses LargeSecureStore by default', () => {
    const client = createSupabase(env);
    expect(client.auth).toBeDefined();
    // supabase-js keeps the options it was given; the storage is a LargeSecureStore.
    expect((client.auth as unknown as { storage: unknown }).storage).toBeInstanceOf(
      LargeSecureStore,
    );
    expect((client.auth as unknown as { flowType: string }).flowType).toBe('pkce');
  });

  it("strips the IdP's provider tokens from GoTrue's token answers before supabase-js sees them (08 §5.7; B08a review F2)", async () => {
    const b64url = (value: object): string =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const accessToken = [
      b64url({ alg: 'ES256', typ: 'JWT' }),
      b64url({ sub: '5b000000-0000-4000-8000-000000000001', iat: now, exp: now + 3600 }),
      'signature',
    ].join('.');
    const answers: Record<string, object> = {
      '/auth/v1/token': {
        access_token: accessToken,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: now + 3600,
        refresh_token: 'fictitious-refresh-2',
        user: { id: '5b000000-0000-4000-8000-000000000001', aud: 'authenticated' },
        provider_token: 'fictitious-provider-token-0d01',
        provider_refresh_token: 'fictitious-provider-refresh-0d01',
      },
      '/rest/v1/rpc/get_public_config': { provider_token: 'not-a-token-answer' },
    };
    const original = globalThis.fetch;
    // The default network, globalThis.fetch, as getSupabase uses it.
    globalThis.fetch = jest.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      return Promise.resolve(
        new Response(JSON.stringify(answers[new URL(url).pathname] ?? {}), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    });
    try {
      const { secureStoreFakes } = jest.requireActual<typeof SecureStoreFakesModule>(
        '../test/secure-store-fakes',
      );
      const client = createSupabase(env, { storage: new LargeSecureStore(secureStoreFakes()) });
      const seen: string[] = [];
      const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
        seen.push(JSON.stringify(session));
      });
      const { data, error } = await client.auth.refreshSession({
        refresh_token: 'fictitious-refresh-1',
      });
      listener.subscription.unsubscribe();
      expect(error).toBeNull();
      expect(data.session?.refresh_token).toBe('fictitious-refresh-2');
      const everything = [JSON.stringify(data), ...seen].join('\n');
      expect(everything).not.toContain('fictitious-provider-token-0d01');
      expect(everything).not.toContain('fictitious-provider-refresh-0d01');
      // Any other answer reaches the caller as the server sent it.
      const rpc = await client.rpc('get_public_config');
      expect(rpc.data).toEqual({ provider_token: 'not-a-token-answer' });
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('the typed client (createClient<Database>; audit L16, B08b)', () => {
  it('knows the generated Database, so an RPC that does not exist is a type error (checked by tsc)', () => {
    const client = createSupabase(env);
    const calls = [
      () => client.rpc('get_public_config'),
      // @ts-expect-error -- no such RPC in the generated Database: a renamed or removed RPC fails typecheck
      () => client.rpc('no_such_rpc'),
    ];
    // The boot's reader takes the app's own client as it is.
    const reader: Parameters<typeof readPublicConfig>[0] = client;
    expect(calls).toHaveLength(2);
    expect(reader).toBe(client);
  });
});

describe('getSupabase', () => {
  it('makes one client for the app, from the build-time values of its profile', () => {
    const first = getSupabase();
    expect(getSupabase()).toBe(first);
    expect(jest.requireMock<{ getEnv: jest.Mock }>('./env').getEnv).toHaveBeenCalledWith(
      'development',
    );
  });
});

describe('getApiUrl (05 M60: the one origin the export link may be on)', () => {
  it('is the build-time API address of the profile, the same one the client is made from', () => {
    expect(getApiUrl()).toBe(env.supabaseUrl);
    expect(jest.requireMock<{ getEnv: jest.Mock }>('./env').getEnv).toHaveBeenCalledWith(
      'development',
    );
  });
});

describe('getSupabase on a runtime without Web Crypto, as Hermes (08 §5.4; B08a review F1)', () => {
  it('installs the shim, so the authorise URL carries an S256 challenge and supabase-js never warns', async () => {
    const before = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    // The operating system's crypto stands in through node:crypto (the module mock is shared with the
    // isolated registry below); the store keeps its own logic on the in-memory fakes.
    const node = jest.requireActual<typeof NodeCryptoModule>('node:crypto');
    jest
      .mocked(getRandomValues)
      .mockImplementation((array) => node.getRandomValues(array as Uint8Array));
    jest.mocked(digest).mockImplementation((_algorithm, data) => {
      const hash = node
        .createHash('sha256')
        .update(data as Uint8Array)
        .digest();
      return Promise.resolve(hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength));
    });
    try {
      expect((globalThis as { crypto?: unknown }).crypto).toBeUndefined();
      let isolated: { getSupabase: typeof getSupabase } | undefined;
      let signIn: typeof SignInModule | undefined;
      jest.isolateModules(() => {
        jest.doMock('./large-secure-store', () => {
          const actual = jest.requireActual<typeof LargeSecureStoreModule>('./large-secure-store');
          const { secureStoreFakes } = jest.requireActual<typeof SecureStoreFakesModule>(
            '../test/secure-store-fakes',
          );
          return {
            ...actual,
            LargeSecureStore: class extends actual.LargeSecureStore {
              constructor() {
                super(secureStoreFakes());
              }
            },
          };
        });
        isolated = jest.requireActual<{ getSupabase: typeof getSupabase }>('./supabase');
        signIn = jest.requireActual<typeof SignInModule>('../features/auth/sign-in');
      });
      if (isolated === undefined || signIn === undefined) throw new Error('modules not loaded');

      const url = new URL(
        await signIn.authorizeUrl(
          isolated.getSupabase().auth,
          'keycloak',
          'cousj-dev://auth/callback',
        ),
      );
      expect(url.searchParams.get('code_challenge_method')).toBe('s256');
      expect(url.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
      const warned = warn.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
      expect(warned).not.toMatch(/WebCrypto API is not supported/);
    } finally {
      warn.mockRestore();
      jest.mocked(getRandomValues).mockReset();
      jest.mocked(digest).mockReset();
      if (before === undefined) Reflect.deleteProperty(globalThis, 'crypto');
      else Object.defineProperty(globalThis, 'crypto', before);
    }
  });
});

describe('bindAutoRefresh (08 §5.7)', () => {
  it('refreshes the session only while the app is in front', () => {
    let listener: ((state: string) => void) | undefined;
    const remove = jest.fn();
    const appState = {
      addEventListener: jest.fn((_type: 'change', l: (state: string) => void) => {
        listener = l;
        return { remove };
      }),
    };
    const auth = { startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() };
    const subscription = bindAutoRefresh(auth, appState);
    expect(appState.addEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    listener?.('active');
    expect(auth.startAutoRefresh).toHaveBeenCalledTimes(1);
    listener?.('background');
    listener?.('inactive');
    expect(auth.stopAutoRefresh).toHaveBeenCalledTimes(2);
    subscription.remove();
    expect(remove).toHaveBeenCalled();
  });
});

describe('installWebCrypto (ADR 0006: SHA-256 for PKCE from the operating system)', () => {
  it('gives a bare runtime getRandomValues and a SHA-256 digest from expo-crypto', async () => {
    const target: { crypto?: Crypto } = {};
    jest.mocked(getRandomValues).mockImplementation((array) => array);
    jest.mocked(digest).mockResolvedValue(new Uint8Array([1, 2, 3]).buffer);
    installWebCrypto(target);

    const array = new Uint8Array(4);
    expect(target.crypto?.getRandomValues(array)).toBe(array);
    expect(getRandomValues).toHaveBeenCalledWith(array);

    const data = new TextEncoder().encode('verifier');
    const hash = await target.crypto?.subtle.digest('SHA-256', data);
    expect(new Uint8Array(hash ?? new ArrayBuffer(0))).toEqual(new Uint8Array([1, 2, 3]));
    expect(digest).toHaveBeenCalledWith(CryptoDigestAlgorithm.SHA256, data);
  });

  it('refuses any other digest, so PKCE cannot quietly fall back to plain', async () => {
    const target: { crypto?: Crypto } = {};
    installWebCrypto(target);
    await expect(target.crypto?.subtle.digest('SHA-1', new Uint8Array())).rejects.toThrow(
      /SHA-256/,
    );
  });

  it('keeps a runtime crypto that already has both, and fills in only what is missing', () => {
    const full = { crypto: { getRandomValues: jest.fn(), subtle: { digest: jest.fn() } } };
    const before = full.crypto;
    installWebCrypto(full as unknown as { crypto?: Crypto });
    expect(full.crypto).toBe(before);
    expect(full.crypto.subtle).toBe(before.subtle);

    const own = jest.fn();
    const half = { crypto: { getRandomValues: own } };
    installWebCrypto(half as unknown as { crypto?: Crypto });
    expect(half.crypto.getRandomValues).toBe(own);
    const { subtle } = half.crypto as unknown as { subtle: Record<string, unknown> };
    expect(typeof subtle['digest']).toBe('function');
  });
});
