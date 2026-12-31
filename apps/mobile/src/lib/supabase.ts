// The app's one Supabase client (05 §2, §7.1; 08 §5.4, §5.7): PKCE, the session in LargeSecureStore, no
// session read from a URL, and the token refresh running only while the app is in front. The client is typed
// with the generated Database (B08b), so a table or an RPC that does not exist fails typecheck.
import { createClient, type Database, type SupportedStorage } from '@cousj/api-client';
import Constants from 'expo-constants';
import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';
import { AppState } from 'react-native';
import { getEnv, type AppEnv, type Env } from './env';
import { limitExchange } from './exchange-limit';
import { keepSession } from './keep-session';
import { LargeSecureStore, dropProviderTokens } from './large-secure-store';
import { healthProbe, startConnectionWatch, watchFetch } from './connection';
import { SESSION_STORAGE_KEY, removeOldDefaultSession } from './stored-session';

/** The auth options of 05 §7.1 (T-AUTH-UNIT-01). */
export function authOptions(storage: SupportedStorage) {
  return {
    flowType: 'pkce',
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  } as const;
}

/**
 * supabase-js makes the PKCE challenge with Web Crypto and quietly falls back to the `plain` method when the
 * runtime has none, as Hermes has none. This gives it the operating system's random numbers and SHA-256
 * through expo-crypto (ADR 0006), only where they are missing, so the challenge is always S256.
 */
export function installWebCrypto(target: { crypto?: Crypto }): void {
  const existing = target.crypto as Partial<Crypto> | undefined;
  const crypto: Partial<Crypto> = existing ?? {};
  if (typeof crypto.getRandomValues !== 'function') {
    crypto.getRandomValues = getRandomValues as Crypto['getRandomValues'];
  }
  if (typeof crypto.subtle?.digest !== 'function') {
    const subtle = {
      digest(algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> {
        const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
        if (name !== 'SHA-256') return Promise.reject(new Error('Only SHA-256 is available'));
        return digest(CryptoDigestAlgorithm.SHA256, data);
      },
    };
    Object.defineProperty(crypto, 'subtle', { value: subtle, configurable: true });
  }
  if (existing === undefined) target.crypto = crypto as Crypto;
}

/** Starts the token refresh when the app comes to the front and stops it when it leaves (05 §7.1). */
export function bindAutoRefresh(
  auth: { startAutoRefresh(): unknown; stopAutoRefresh(): unknown },
  appState: {
    addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
  },
): { remove(): void } {
  return appState.addEventListener('change', (state) => {
    if (state === 'active') void auth.startAutoRefresh();
    else void auth.stopAutoRefresh();
  });
}

/**
 * The network supabase-js gets: GoTrue's token answers (the PKCE exchange and every refresh) lose
 * `provider_token` and `provider_refresh_token` before supabase-js reads them, so no onAuthStateChange
 * subscriber, store or log line ever holds them (08 §5.7). Every other answer passes as the server sent it.
 */
export function withoutProviderTokens(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await base(input, init);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!response.ok || !new URL(url).pathname.endsWith('/auth/v1/token')) return response;
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    return new Response(dropProviderTokens(await response.text()), {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}

export { SESSION_STORAGE_KEY };

export function createSupabase(
  env: Pick<Env, 'supabaseUrl' | 'supabasePublishableKey'>,
  options: { storage?: SupportedStorage; fetch?: typeof fetch } = {},
) {
  const base = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  return createClient<Database>(env.supabaseUrl, env.supabasePublishableKey, {
    auth: {
      ...authOptions(options.storage ?? new LargeSecureStore()),
      storageKey: SESSION_STORAGE_KEY,
    },
    global: { fetch: withoutProviderTokens(keepSession(limitExchange(base))) },
  });
}

type Client = ReturnType<typeof createSupabase>;
let client: Client | undefined;

/** The app's client, made on first use from this build's values (05 §18.2). */
export function getSupabase(): Client {
  if (client === undefined) {
    installWebCrypto(globalThis);
    const extra: Record<string, unknown> = Constants.expoConfig?.extra ?? {};
    const env = getEnv(extra['appEnv'] as AppEnv);
    const base: typeof fetch = (input, init) => globalThis.fetch(input, init);
    const storage = new LargeSecureStore();
    client = createSupabase(env, { storage, fetch: watchFetch(base) });
    // A store that cannot be written now is tried again at the next start.
    void removeOldDefaultSession(storage, env.supabaseUrl).catch(() => undefined);
    bindAutoRefresh(client.auth, AppState);
    startConnectionWatch({
      probe: healthProbe(env.supabaseUrl, env.supabasePublishableKey, base),
      appState: AppState,
    });
  }
  return client;
}

/**
 * This build's API address (the public Supabase URL): the one origin a signed link of the data export may be on
 * (05 M60), read the same way getSupabase reads it.
 */
export function getApiUrl(): string {
  const extra: Record<string, unknown> = Constants.expoConfig?.extra ?? {};
  return getEnv(extra['appEnv'] as AppEnv).supabaseUrl;
}
