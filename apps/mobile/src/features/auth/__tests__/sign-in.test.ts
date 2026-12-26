// The sign-in calls (05 §6.1 steps 3 and 5; 08 §5.2, §5.4, §5.7) on a real supabase-js client whose network
// is faked: the authorise URL asks for `openid profile email` only, with an S256 PKCE challenge; the code
// exchange returns a session without the IdP's provider tokens, which are in no storage, no memory and no
// log line afterwards (T-AUTH-UNIT-02).
import { LargeSecureStore } from '../../../lib/large-secure-store';
import { SESSION_STORAGE_KEY, createSupabase } from '../../../lib/supabase';
import { secureStoreFakes } from '../../../test/secure-store-fakes';
import {
  SIGN_IN_SCOPES,
  STEP_UP_PROMPT,
  authorizeUrl,
  completeCallback,
  exchangeCode,
  isStepUpRunning,
  signIn,
  signOut,
} from '../sign-in';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const URL_BASE = 'http://api.127.0.0.1.sslip.io:54321';
const REDIRECT = 'cousj-dev://auth/callback';
const PROVIDER_TOKEN = 'fictitious-provider-token-0d00';
const PROVIDER_REFRESH = 'fictitious-provider-refresh-0d00';

const b64url = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const accessToken = [
  b64url({ alg: 'ES256', typ: 'JWT' }),
  b64url({
    sub: '5b000000-0000-4000-8000-000000000001',
    role: 'authenticated',
    iat: now,
    exp: now + 3600,
  }),
  'signature',
].join('.');

/** GoTrue's answer to grant_type=pkce, with the provider tokens Supabase hands back to the client. */
const tokenResponse = {
  access_token: accessToken,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: now + 3600,
  refresh_token: 'fictitious-refresh',
  user: {
    id: '5b000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    app_metadata: { provider: 'keycloak' },
  },
  provider_token: PROVIDER_TOKEN,
  provider_refresh_token: PROVIDER_REFRESH,
};

function client(answer: { status: number; body: object } = { status: 200, body: tokenResponse }) {
  const fakes = secureStoreFakes();
  const storage = new LargeSecureStore(fakes);
  const requests: { url: string; body: string }[] = [];
  const fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    requests.push({ url, body: typeof init?.body === 'string' ? init.body : '' });
    return Promise.resolve(
      new Response(JSON.stringify(answer.body), {
        status: answer.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
  const supabase = createSupabase(
    { supabaseUrl: URL_BASE, supabasePublishableKey: 'sb_publishable_0000000000000000' },
    { storage, fetch: fetch as unknown as typeof globalThis.fetch },
  );
  return { supabase, fakes, storage, requests };
}

describe('SIGN_IN_SCOPES (08 §5.2)', () => {
  it('is openid profile email, with no offline_access', () => {
    expect(SIGN_IN_SCOPES).toBe('openid profile email');
    expect(SIGN_IN_SCOPES.split(' ')).not.toContain('offline_access');
  });
});

describe('authorizeUrl (05 §6.1 step 3)', () => {
  it("opens GoTrue's authorise endpoint for the provider, with the app's scopes and an S256 challenge", async () => {
    const { supabase, fakes } = client();
    const url = new URL(await authorizeUrl(supabase.auth, 'keycloak', REDIRECT));
    expect(`${url.origin}${url.pathname}`).toBe(`${URL_BASE}/auth/v1/authorize`);
    expect(url.searchParams.get('provider')).toBe('keycloak');
    expect(url.searchParams.get('redirect_to')).toBe(REDIRECT);
    expect(url.searchParams.get('scopes')).toBe('openid profile email');
    expect(url.searchParams.get('code_challenge_method')).toBe('s256');
    expect(url.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    expect(url.toString()).not.toContain('offline_access');
    // The PKCE verifier is kept in LargeSecureStore, encrypted, for the exchange (M03's accept line).
    expect(fakes.blobs.map.size).toBeGreaterThan(0);
  });

  it('asks which account signs in, on every attempt and for each provider: prompt=select_account (B08b; 08 §5.4 step 2)', async () => {
    // Sign out ends the session in the app only (08 §5.7), so the provider's own session may still be in
    // the phone's browser: no attempt may reuse it silently, the first no more than the next.
    const { supabase } = client();
    for (const provider of ['keycloak', 'keycloak', 'azure'] as const) {
      const url = new URL(await authorizeUrl(supabase.auth, provider, REDIRECT));
      expect(url.searchParams.getAll('prompt')).toEqual(['select_account']);
    }
  });
});

describe('authorizeUrl for a step-up (05 §6.13; 08 §5.9)', () => {
  it('asks the provider to sign the member in again: prompt=login, never the silent session', async () => {
    const { supabase } = client();
    for (const provider of ['keycloak', 'azure'] as const) {
      const url = new URL(await authorizeUrl(supabase.auth, provider, REDIRECT, STEP_UP_PROMPT));
      expect(url.searchParams.getAll('prompt')).toEqual(['login']);
      // 05 §6.13 step 1 asks for max_age=0 too: the provider may not answer from a session it already holds.
      expect(url.searchParams.getAll('max_age')).toEqual(['0']);
    }
  });

  it('an ordinary sign-in sends no max_age', async () => {
    const { supabase } = client();
    const url = new URL(await authorizeUrl(supabase.auth, 'keycloak', REDIRECT));
    expect(url.searchParams.has('max_age')).toBe(false);
  });
});

describe('signIn as a step-up (05 §6.13; B43)', () => {
  // A member who is signed in already: the shortcut "a session exists, the code was used" is for M02/M03 only.
  // A step-up must exchange its code, or the session stays the old one and the server still sees a stale sign-in.
  function fakeAuth(hasSession: boolean) {
    const exchange = jest.fn(() =>
      Promise.resolve({ data: { session: { access_token: 'new' } }, error: null }),
    );
    const auth = {
      signInWithOAuth: jest.fn(() =>
        Promise.resolve({ data: { url: `${URL_BASE}/auth/v1/authorize?x=1` }, error: null }),
      ),
      exchangeCodeForSession: exchange,
      getSession: jest.fn(() =>
        Promise.resolve({ data: { session: hasSession ? { access_token: 'old' } : null } }),
      ),
    };
    return { auth: auth as unknown as Parameters<typeof signIn>[0]['auth'], exchange };
  }
  const browser = {
    openAuthSessionAsync: jest.fn(() =>
      Promise.resolve({ type: 'success', url: `${REDIRECT}?code=fictitious-step-up-code` }),
    ),
  };
  const deps = (auth: Parameters<typeof signIn>[0]['auth'], prompt?: string) => ({
    auth,
    browser,
    provider: 'keycloak' as const,
    redirectTo: REDIRECT,
    ephemeral: false,
    ...(prompt === undefined ? {} : { prompt }),
  });

  it('exchanges its code although a session exists, and clears its mark afterwards', async () => {
    const { auth, exchange } = fakeAuth(true);
    const promised = signIn(deps(auth, STEP_UP_PROMPT));
    expect(isStepUpRunning()).toBe(true);
    expect(await promised).toEqual({ kind: 'signedIn' });
    expect(exchange).toHaveBeenCalledTimes(1);
    expect(isStepUpRunning()).toBe(false);
  });

  it('an ordinary sign-in with a session already made still does not exchange twice', async () => {
    const { auth, exchange } = fakeAuth(true);
    expect(await signIn(deps(auth))).toEqual({ kind: 'signedIn' });
    expect(exchange).not.toHaveBeenCalled();
  });

  it('keeps its mark until the last of two overlapping step-ups has settled', async () => {
    const first = fakeAuth(true);
    const second = fakeAuth(true);
    let release: (value: never) => void = () => undefined;
    browser.openAuthSessionAsync.mockImplementationOnce(
      () => new Promise((resolve) => (release = resolve as never)),
    );
    const slow = signIn(deps(first.auth, STEP_UP_PROMPT));
    expect(await signIn(deps(second.auth, STEP_UP_PROMPT))).toEqual({ kind: 'signedIn' });
    expect(isStepUpRunning()).toBe(true);
    release({ type: 'cancel' } as never);
    await slow;
    expect(isStepUpRunning()).toBe(false);
  });

  it('clears its mark when the browser is cancelled', async () => {
    const { auth } = fakeAuth(true);
    browser.openAuthSessionAsync.mockResolvedValueOnce({ type: 'cancel' } as never);
    expect(await signIn(deps(auth, STEP_UP_PROMPT))).toEqual({
      kind: 'failed',
      error: { code: 'auth.cancelled' },
    });
    expect(isStepUpRunning()).toBe(false);
  });
});

describe('exchangeCode (05 §6.1 step 5)', () => {
  it('T-AUTH-UNIT-02: drops the provider tokens from memory, storage and every log line', async () => {
    const lines: string[] = [];
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        lines.push(
          args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' '),
        );
      }),
    );
    const { supabase, fakes, storage, requests } = client();
    await authorizeUrl(supabase.auth, 'keycloak', REDIRECT);

    const session = await exchangeCode(supabase.auth, 'fictitious-auth-code');

    expect(requests.at(-1)?.url).toBe(`${URL_BASE}/auth/v1/token?grant_type=pkce`);
    expect(JSON.parse(requests.at(-1)?.body ?? '{}')).toHaveProperty(
      'auth_code',
      'fictitious-auth-code',
    );
    expect(session.access_token).toBe(accessToken);
    expect(session).not.toHaveProperty('provider_token');
    expect(session).not.toHaveProperty('provider_refresh_token');

    const { data } = await supabase.auth.getSession();
    expect(data.session?.refresh_token).toBe('fictitious-refresh');
    expect(data.session).not.toHaveProperty('provider_token');
    expect(data.session).not.toHaveProperty('provider_refresh_token');

    const stored: string[] = [];
    for (const key of fakes.blobs.map.keys()) stored.push((await storage.getItem(key)) ?? '');
    const everything = [
      ...stored,
      ...fakes.blobs.map.values(),
      ...fakes.keys.map.values(),
      ...lines,
    ].join('\n');
    expect(everything).toContain('fictitious-refresh');
    expect(everything).not.toContain(PROVIDER_TOKEN);
    expect(everything).not.toContain(PROVIDER_REFRESH);
    for (const spy of spies) spy.mockRestore();
  });

  it('T-AUTH-UNIT-02: no onAuthStateChange subscriber sees the provider tokens, on the exchange or a refresh (B08a review F2)', async () => {
    const { supabase, requests } = client();
    const seen: { event: string; session: string }[] = [];
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      seen.push({ event, session: JSON.stringify(session) });
    });
    await authorizeUrl(supabase.auth, 'keycloak', REDIRECT);
    await exchangeCode(supabase.auth, 'fictitious-auth-code');
    await supabase.auth.refreshSession();
    data.subscription.unsubscribe();

    expect(requests.map((r) => r.url)).toEqual(
      expect.arrayContaining([
        `${URL_BASE}/auth/v1/token?grant_type=pkce`,
        `${URL_BASE}/auth/v1/token?grant_type=refresh_token`,
      ]),
    );
    expect(seen.map((s) => s.event)).toEqual(
      expect.arrayContaining(['SIGNED_IN', 'TOKEN_REFRESHED']),
    );
    const everything = seen.map((s) => s.session).join('\n');
    expect(everything).toContain(accessToken);
    expect(everything).not.toContain(PROVIDER_TOKEN);
    expect(everything).not.toContain(PROVIDER_REFRESH);
  });

  it('throws on a refused exchange and keeps no session', async () => {
    const { supabase } = client({
      status: 400,
      body: { code: 400, error_code: 'bad_code_verifier', msg: 'code challenge does not match' },
    });
    await authorizeUrl(supabase.auth, 'keycloak', REDIRECT);
    await expect(exchangeCode(supabase.auth, 'fictitious-auth-code')).rejects.toThrow();
    expect((await supabase.auth.getSession()).data.session).toBeNull();
  });
});

describe('a GoTrue 5xx at the exchange on the real client (review round 2)', () => {
  it('is unknown (S-ERR with Try again), never network: auth-js calls a 503 retryable too', async () => {
    const { supabase } = client({ status: 503, body: { msg: 'unavailable' } });
    await authorizeUrl(supabase.auth, 'keycloak', REDIRECT);
    await expect(
      completeCallback(supabase.auth, `${REDIRECT}?code=6f0c1d2e-0000-4000-8000-00000000c0de`),
    ).resolves.toEqual({ kind: 'failed', error: { code: 'unknown' } });
  });
});

describe('signOut on the real client (05 §6.1 Sign-out; 08 §5.7, Q85 A)', () => {
  it.each([
    ['GoTrue answers', 200],
    ['GoTrue cannot be reached', 503],
  ])(
    "asks GoTrue to end this session only, and the app's session is gone (%s)",
    async (_label, status) => {
      const answer = { status: 200, body: tokenResponse as object };
      const { supabase, requests, fakes, storage } = client(answer);
      await authorizeUrl(supabase.auth, 'keycloak', REDIRECT);
      await exchangeCode(supabase.auth, 'fictitious-auth-code');
      expect((await supabase.auth.getSession()).data.session).not.toBeNull();
      answer.status = status;
      answer.body = status === 200 ? {} : { msg: 'unavailable' };
      const events: string[] = [];
      const { data } = supabase.auth.onAuthStateChange((event) => events.push(event));
      const rerunBoot = jest.fn(() => Promise.resolve(null));

      await signOut({
        client: supabase,
        store: storage,
        storageKey: SESSION_STORAGE_KEY,
        endSession: null,
        rerunBoot,
      });
      data.subscription.unsubscribe();

      // supabase-js ended it and emitted SIGNED_OUT, whose re-run is the boot gate's own (#209).
      expect(events).toContain('SIGNED_OUT');
      expect(rerunBoot).not.toHaveBeenCalled();

      const logout = requests.filter((r) => r.url.includes('/auth/v1/logout'));
      expect(logout.map((r) => new URL(r.url).searchParams.get('scope'))).toEqual(['local']);
      expect((await supabase.auth.getSession()).data.session).toBeNull();
      expect(fakes.blobs.map.size).toBe(0);
    },
  );

  it('leaves nothing stored when the access token has expired and GoTrue cannot be reached (review round 1)', async () => {
    // supabase-js must refresh an expired token before it signs out; with GoTrue unreachable the refresh
    // fails retryably and supabase-js returns its error before it removes the stored session.
    const expired = { ...tokenResponse, expires_in: 1, expires_at: now - 60 };
    const answer = { status: 200, body: expired as object };
    const { supabase, storage, fakes } = client(answer);
    await authorizeUrl(supabase.auth, 'keycloak', REDIRECT);
    await exchangeCode(supabase.auth, 'fictitious-auth-code');
    expect(fakes.blobs.map.has(SESSION_STORAGE_KEY)).toBe(true);
    answer.status = 503;
    answer.body = { msg: 'unavailable' };
    // The listener's first emit refreshes the expired token, which fails: auth-js warns on the console.
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const events: string[] = [];
    const { data } = supabase.auth.onAuthStateChange((event) => events.push(event));
    const rerunBoot = jest.fn(() => Promise.resolve(null));

    await signOut({
      client: supabase,
      store: storage,
      storageKey: SESSION_STORAGE_KEY,
      endSession: null,
      rerunBoot,
    });
    data.subscription.unsubscribe();

    expect(fakes.blobs.map.size).toBe(0);
    expect(fakes.keys.map.size).toBe(0);
    // auth-js emitted no SIGNED_OUT for this removal, so signOut ran the boot gate itself (#209).
    expect(events).not.toContain('SIGNED_OUT');
    expect(rerunBoot).toHaveBeenCalledTimes(1);
    expect((await supabase.auth.getSession()).data.session).toBeNull();
    warn.mockRestore();
  });
});
