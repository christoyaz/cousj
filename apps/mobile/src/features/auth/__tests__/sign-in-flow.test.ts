// The sign-in and sign-out flow (05 §6.1 steps 3–6 and Sign-out, M02, M03; 08 §5.4, §5.7) with a fake
// Auth client and a fake system browser: what each answer of the browser and of GoTrue becomes, which
// errors.* code the member sees, and that the code is exchanged once (Sign out: sign-out.test.ts). No result
// carries the code, a token or the server's words.
import { completeCallback, signIn, type AuthBrowser, type SignInDeps } from '../sign-in';

const REDIRECT = 'cousj-dev://auth/callback';
const AUTHORIZE = 'http://api.127.0.0.1.sslip.io:54321/auth/v1/authorize?provider=keycloak';
const CODE = '6f0c1d2e-0000-4000-8000-00000000c0de';

/** auth-js's retryable error: status 0 when the fetch threw, the HTTP status for a 5xx (lib/fetch.ts). */
class FetchFailure extends Error {
  override name = 'AuthRetryableFetchError';
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

function fakes(
  options: {
    browser?: Awaited<ReturnType<AuthBrowser['openAuthSessionAsync']>> | Error;
    exchange?: Error;
    authorize?: Error;
    session?: object | null;
  } = {},
) {
  const calls: string[] = [];
  const auth = {
    signInWithOAuth: jest.fn(() =>
      Promise.resolve(
        options.authorize === undefined
          ? { data: { provider: 'keycloak', url: AUTHORIZE }, error: null }
          : { data: { provider: 'keycloak', url: null }, error: options.authorize },
      ),
    ),
    getSession: jest.fn(() =>
      Promise.resolve({ data: { session: options.session ?? null }, error: null }),
    ),
    exchangeCodeForSession: jest.fn((code: string) => {
      calls.push(`exchange ${code}`);
      return Promise.resolve(
        options.exchange === undefined
          ? { data: { session: { access_token: 'fictitious-access' } }, error: null }
          : { data: { session: null }, error: options.exchange },
      );
    }),
  };
  const browser = {
    openAuthSessionAsync: jest.fn(() =>
      options.browser instanceof Error
        ? Promise.reject(options.browser)
        : Promise.resolve(options.browser ?? { type: 'success', url: `${REDIRECT}?code=${CODE}` }),
    ),
  };
  const deps = {
    auth,
    browser,
    provider: 'keycloak',
    redirectTo: REDIRECT,
    ephemeral: false,
  } as unknown as SignInDeps;
  return { auth: auth as typeof auth & SignInDeps['auth'], browser, deps, calls };
}

describe('signIn (05 §6.1 steps 3–5; M02)', () => {
  it("opens GoTrue's authorise URL in the system browser's auth session, back to the build's redirect", async () => {
    const { deps, browser, auth } = fakes();
    await expect(signIn(deps)).resolves.toEqual({ kind: 'signedIn' });
    expect(auth.signInWithOAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'keycloak',
        options: expect.objectContaining({
          redirectTo: REDIRECT,
          skipBrowserRedirect: true,
        }) as unknown,
      }),
    );
    expect(browser.openAuthSessionAsync).toHaveBeenCalledWith(AUTHORIZE, REDIRECT, {
      preferEphemeralSession: false,
    });
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith(CODE);
  });

  it('asks for an ephemeral browser session only when told to (the e2e build, PLAN F3)', async () => {
    const { deps, browser } = fakes();
    await signIn({ ...deps, ephemeral: true });
    expect(browser.openAuthSessionAsync).toHaveBeenCalledWith(AUTHORIZE, REDIRECT, {
      preferEphemeralSession: true,
    });
  });

  it.each(['cancel', 'dismiss', 'locked', 'opened'])(
    'a browser that answers %s is a cancelled sign-in, with no exchange',
    async (type) => {
      const { deps, auth } = fakes({ browser: { type } });
      await expect(signIn(deps)).resolves.toEqual({
        kind: 'failed',
        error: { code: 'auth.cancelled' },
      });
      expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    },
  );

  it('a refused account (access_denied from the sign-in hook) is not_eligible, with no exchange', async () => {
    const { deps, auth } = fakes({
      browser: {
        type: 'success',
        url: `${REDIRECT}?error=access_denied&error_description=not_eligible`,
      },
    });
    await expect(signIn(deps)).resolves.toEqual({
      kind: 'failed',
      error: { code: 'not_eligible' },
    });
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it.each([
    ['a token in the fragment', `${REDIRECT}?code=${CODE}#access_token=fictitious`],
    ['no code', REDIRECT],
    ['a server error', `${REDIRECT}?error=server_error&error_description=${CODE}`],
    ['no URL', undefined],
  ])('a callback with %s is the generic error, never an exchange', async (_label, url) => {
    const { deps, auth } = fakes({ browser: { type: 'success', url } });
    const result = await signIn(deps);
    expect(result).toEqual({ kind: 'failed', error: { code: 'unknown' } });
    expect(JSON.stringify(result)).not.toContain(CODE);
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('an exchange that never reached the server is network; any other refusal is unknown, with nothing of the error', async () => {
    const offline = fakes({ exchange: new FetchFailure(`fetch failed for ${CODE}`) });
    await expect(signIn(offline.deps)).resolves.toEqual({
      kind: 'failed',
      error: { code: 'network' },
    });
    // A GoTrue 500 or a gateway 502 is retryable for auth-js too, but it is no lost connection: S-ERR.
    for (const status of [500, 502, 503, 504, 520, 530]) {
      const down = fakes({ exchange: new FetchFailure('Bad Gateway', status) });
      await expect(signIn(down.deps)).resolves.toEqual({
        kind: 'failed',
        error: { code: 'unknown' },
      });
    }
    const refused = fakes({ exchange: new Error(`invalid flow state ${CODE}`) });
    const result = await signIn(refused.deps);
    expect(result).toEqual({ kind: 'failed', error: { code: 'unknown' } });
    expect(JSON.stringify(result)).not.toContain(CODE);
  });

  it('a browser that cannot open, or an authorise URL that cannot be made, fails without opening anything else', async () => {
    const broken = fakes({ browser: new Error('no browser') });
    await expect(signIn(broken.deps)).resolves.toEqual({
      kind: 'failed',
      error: { code: 'unknown' },
    });
    const noUrl = fakes({ authorize: new FetchFailure('offline') });
    await expect(signIn(noUrl.deps)).resolves.toEqual({
      kind: 'failed',
      error: { code: 'network' },
    });
    expect(noUrl.browser.openAuthSessionAsync).not.toHaveBeenCalled();
  });
});

describe('completeCallback (M03: the same URL may reach the callback route on Android)', () => {
  it('exchanges one code once, even when the browser and the route hand it over together', async () => {
    const { auth, calls } = fakes();
    const url = `${REDIRECT}?code=${CODE}`;
    const [a, b] = await Promise.all([completeCallback(auth, url), completeCallback(auth, url)]);
    expect([a, b]).toEqual([{ kind: 'signedIn' }, { kind: 'signedIn' }]);
    expect(calls).toEqual([`exchange ${CODE}`]);
  });

  it('skips the exchange when the attempt already made a session (idempotent)', async () => {
    const { auth } = fakes({ session: { access_token: 'fictitious-access' } });
    await expect(completeCallback(auth, `${REDIRECT}?code=${CODE}`)).resolves.toEqual({
      kind: 'signedIn',
    });
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
});

describe('the page gave up before the exchange started (05 §9.1’s 15 s)', () => {
  it('never starts it afterwards', async () => {
    jest.useFakeTimers();
    try {
      const { auth } = fakes();
      let answer: () => void = () => undefined;
      auth.getSession.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = () => resolve({ data: { session: null }, error: null });
          }),
      );
      const done = completeCallback(auth, `${REDIRECT}?code=${CODE}`);
      await jest.advanceTimersByTimeAsync(15_000);
      await expect(done).resolves.toEqual({ kind: 'failed', error: { code: 'timeout' } });
      answer();
      await jest.advanceTimersByTimeAsync(1);
      expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
