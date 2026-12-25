// The console's AuthProvider (design 06 §4.2, §4.3, §4.4; R-5; 08 §5.7): it starts the PKCE sign-in, finishes the
// callback without keeping the provider's tokens, reads whoami and starts the staff session, and ends a session
// locally (sign-out, verifiers, query cache). The client is a fake with the parts the provider uses; the real
// supabase-js is covered with the callback page (the next part). Queried by role and name (09 §4.10).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth, type AuthClient, type AuthContextValue } from './AuthProvider';
import { createConsoleAuthStorage } from './consoleAuthStorage';

const USER_ID = '00000000-0000-4000-8000-00000000a0d1';

interface Whoami {
  roles: string[];
  account_status: string;
  aal: string;
  mfa: { required: boolean; enrolled: boolean };
}
const STAFF: Whoami = {
  roles: ['moderator'],
  account_status: 'active',
  aal: 'aal2',
  mfa: { required: true, enrolled: true },
};

function whoamiAnswer(over: Partial<Whoami> = {}) {
  return {
    user_id: USER_ID,
    display_name: 'Test Moderator',
    environment: 'local',
    wallet_provider: 'mock',
    flags: {},
    ...STAFF,
    ...over,
  };
}

type Answer = { data: unknown; error: unknown; status: number };
const OK = (data: unknown): Answer => ({ data, error: null, status: 200 });
const FAIL = (message: string, status = 400): Answer => ({
  data: null,
  error: { message },
  status,
});

interface Factor {
  id: string;
  factor_type: string;
  status: string;
}
type AuthListener = (event: string, session: unknown) => void;

function fakeClient(answers: Record<string, Answer | Error | 'hang' | (() => Promise<Answer>)>) {
  const calls: string[] = [];
  const listeners: AuthListener[] = [];
  const unsubscribe = vi.fn();
  const auth = {
    signInWithOAuth: vi.fn(() =>
      Promise.resolve({ data: { url: 'https://idp.test' }, error: null }),
    ),
    exchangeCodeForSession: vi.fn(() =>
      Promise.resolve({ data: { session: null }, error: null as { name: string } | null }),
    ),
    signOut: vi.fn(() => Promise.resolve({ error: null })),
    mfa: {
      listFactors: vi.fn(() =>
        Promise.resolve({ data: { all: [] as Factor[] }, error: null as object | null }),
      ),
      unenroll: vi.fn(() => Promise.resolve({ error: null as object | null })),
      enroll: vi.fn(() =>
        Promise.resolve({
          data: {
            id: 'factor-new',
            totp: {
              qr_code: 'data:image/svg+xml;utf8,<svg/>',
              secret: 'SECRET-PLACEHOLDER',
              uri: 'otpauth://x',
            },
          },
          error: null as object | null,
        }),
      ),
      challengeAndVerify: vi.fn(() =>
        Promise.resolve({
          data: { access_token: 'token-placeholder' },
          error: null as { code?: string } | null,
        }),
      ),
    },
    onAuthStateChange: vi.fn((listener: AuthListener) => {
      listeners.push(listener);
      return { data: { subscription: { unsubscribe } } };
    }),
  };
  const client = {
    auth,
    rpc: (name: string) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push(name);
        const answer = answers[name];
        if (answer === 'hang') {
          // Answers only when the caller's time limit aborts it, as the real client does.
          return new Promise<Answer>((resolve) => {
            signal.addEventListener('abort', () => {
              resolve({ data: null, error: { name: 'AbortError', message: 'aborted' }, status: 0 });
            });
          });
        }
        if (typeof answer === 'function') return answer();
        if (answer instanceof Error) return Promise.reject(answer);
        return Promise.resolve(answer ?? FAIL('unknown'));
      },
    }),
  };
  return { client: client as unknown as AuthClient, auth, calls, listeners, unsubscribe };
}

let latest: AuthContextValue;
function Probe() {
  const auth = useAuth();
  useEffect(() => {
    latest = auth;
  });
  return <p>{auth.staff === null ? 'no staff' : `staff ${auth.staff.userId}`}</p>;
}

function setup(
  answers: Record<string, Answer | Error | 'hang' | (() => Promise<Answer>)>,
  queryClient = new QueryClient(),
) {
  const fake = fakeClient(answers);
  const storage = createConsoleAuthStorage();
  const clearVerifiers = vi.spyOn(storage, 'clearVerifiers');
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider client={fake.client} storage={storage}>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { ...fake, storage, clearVerifiers, queryClient };
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('AuthProvider.signIn', () => {
  it('starts the PKCE sign-in at the IdP with the callback and the three scopes', async () => {
    const { auth } = setup({});
    await act(async () => {
      expect(await latest.signIn('keycloak')).toBe(true);
    });
    expect(auth.signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'keycloak',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        scopes: 'openid profile email',
      },
    });
  });

  it('says it failed when GoTrue refuses, and when the call rejects, and leaves no verifier', async () => {
    const { auth, clearVerifiers } = setup({});
    auth.signInWithOAuth.mockResolvedValueOnce({
      data: { url: '' },
      error: { name: 'x' },
    } as never);
    await act(async () => {
      expect(await latest.signIn('azure')).toBe(false);
    });
    auth.signInWithOAuth.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      expect(await latest.signIn('azure')).toBe(false);
    });
    expect(clearVerifiers).toHaveBeenCalledTimes(2);
  });
});

describe('AuthProvider.completeSignIn', () => {
  it('exchanges the code, keeps nothing of the answer, and clears the verifiers', async () => {
    const { auth, clearVerifiers } = setup({});
    auth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { session: { access_token: 'a', provider_token: 'p', provider_refresh_token: 'r' } },
      error: null,
    } as never);
    let outcome = '';
    await act(async () => {
      outcome = await latest.completeSignIn('code-placeholder');
    });
    expect(outcome).toBe('signed_in');
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('code-placeholder');
    expect(clearVerifiers).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(latest)).not.toContain('provider');
    expect(window.localStorage.length).toBe(0);
  });

  it('names a missing verifier, whatever else fails stays a plain failure; verifiers are cleared both times', async () => {
    const { auth, clearVerifiers } = setup({});
    auth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { session: null },
      error: { name: 'AuthPKCECodeVerifierMissingError' },
    });
    await act(async () => {
      expect(await latest.completeSignIn('c')).toBe('verifier_missing');
    });
    auth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { session: null },
      error: { name: 'AuthApiError' },
    });
    await act(async () => {
      expect(await latest.completeSignIn('c')).toBe('failed');
    });
    auth.exchangeCodeForSession.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      expect(await latest.completeSignIn('c')).toBe('failed');
    });
    expect(clearVerifiers).toHaveBeenCalledTimes(3);
  });

  it('with no code (the IdP sent an error) fails without any exchange and clears the verifiers', async () => {
    const { auth, clearVerifiers } = setup({});
    await act(async () => {
      expect(await latest.completeSignIn(null)).toBe('failed');
    });
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(clearVerifiers).toHaveBeenCalledTimes(1);
  });
});

describe('AuthProvider.startStaffSession (06 §4.2 steps 4 and 5)', () => {
  const start = () => latest.startStaffSession();

  it('starts the session of an active moderator who has passed MFA, and keeps who they are', async () => {
    const { calls } = setup({
      admin_whoami: OK(whoamiAnswer()),
      admin_session_start: OK({ started_at: '2026-12-17T08:00:00Z' }),
    });
    await act(async () => {
      expect(await start()).toBe('ready');
    });
    expect(calls).toEqual(['admin_whoami', 'admin_session_start']);
    expect(screen.getByText(`staff ${USER_ID}`)).toBeTruthy();
    expect(latest.startedAt).toBe('2026-12-17T08:00:00Z');
  });

  it('sends a member with no role to not_staff, before the account status and before any session', async () => {
    const { calls } = setup({
      admin_whoami: OK(whoamiAnswer({ roles: [], account_status: 'suspended' })),
    });
    await act(async () => {
      expect(await start()).toBe('not_staff');
    });
    expect(calls).toEqual(['admin_whoami']);
    expect(latest.staff).toBeNull();
  });

  it.each(['suspended', 'banned', 'deleting'])(
    'sends a staff member whose account is %s to restricted',
    async (status) => {
      const { calls } = setup({ admin_whoami: OK(whoamiAnswer({ account_status: status })) });
      await act(async () => {
        expect(await start()).toBe('restricted');
      });
      expect(calls).toEqual(['admin_whoami']);
    },
  );

  it('sends staff who owe MFA at aal1 to mfa_required, keeping whoami for the MFA page', async () => {
    const { calls } = setup({
      admin_whoami: OK(whoamiAnswer({ aal: 'aal1', mfa: { required: true, enrolled: false } })),
    });
    await act(async () => {
      expect(await start()).toBe('mfa_required');
    });
    expect(calls).toEqual(['admin_whoami']);
    expect(latest.staff?.mfa).toEqual({ required: true, enrolled: false });
    expect(latest.startedAt).toBeNull();
  });

  it('starts the session at aal1 when the server does not require MFA', async () => {
    setup({
      admin_whoami: OK(whoamiAnswer({ aal: 'aal1', mfa: { required: false, enrolled: false } })),
      admin_session_start: OK({ started_at: '2026-12-17T08:00:00Z' }),
    });
    await act(async () => {
      expect(await start()).toBe('ready');
    });
  });

  it.each([
    ['mfa_required', 'mfa_required'],
    ['forbidden', 'not_staff'],
  ])(
    'trusts the server over whoami: %s from the session start routes to %s',
    async (code, outcome) => {
      setup({ admin_whoami: OK(whoamiAnswer()), admin_session_start: FAIL(code, 403) });
      await act(async () => {
        expect(await start()).toBe(outcome);
      });
    },
  );

  it.each([
    ['a server error', { admin_whoami: FAIL('rate_limited', 429) }],
    ['a malformed answer', { admin_whoami: OK({ roles: 'moderator' }) }],
    ['a call that rejects', { admin_whoami: new Error('offline') }],
    [
      'a session start that fails',
      { admin_whoami: OK(whoamiAnswer()), admin_session_start: FAIL('internal', 500) },
    ],
  ])('fails closed on %s: no staff is kept', async (_name, answers) => {
    setup(answers);
    await act(async () => {
      expect(await start()).toBe('failed');
    });
    expect(latest.staff).toBeNull();
    expect(latest.startedAt).toBeNull();
  });

  it('gives up on a call that never answers after exactly ten seconds', async () => {
    vi.useFakeTimers();
    setup({ admin_whoami: 'hang' });
    let outcome = '';
    act(() => {
      void start().then((value) => {
        outcome = value;
      });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_999);
    });
    expect(outcome).toBe('');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(outcome).toBe('failed');
  });

  it('checks the account status before MFA: a suspended account at aal1 is restricted', async () => {
    setup({
      admin_whoami: OK(
        whoamiAnswer({
          account_status: 'suspended',
          aal: 'aal1',
          mfa: { required: true, enrolled: true },
        }),
      ),
    });
    await act(async () => {
      expect(await start()).toBe('restricted');
    });
  });

  it.each([
    ['whoami', 'admin_whoami', 'a SIGNED_OUT event'],
    ['whoami', 'admin_whoami', 'endLocal'],
    ['the session start', 'admin_session_start', 'a SIGNED_OUT event'],
    ['the session start', 'admin_session_start', 'endLocal'],
  ])('keeps nothing when a sign-out overtakes %s (%s: %s)', async (_step, deferred, signOutBy) => {
    let finish: (answer: Answer) => void = () => undefined;
    // The late answer would, if kept, be a member who owes MFA (whoami) or a started session.
    const late =
      deferred === 'admin_whoami'
        ? OK(whoamiAnswer({ aal: 'aal1', mfa: { required: true, enrolled: true } }))
        : OK({ started_at: '2026-12-17T08:00:00Z' });
    const { client, listeners } = fakeClient({
      admin_whoami: OK(whoamiAnswer()),
      admin_session_start: OK({ started_at: '2026-12-17T08:00:00Z' }),
      [deferred]: () =>
        new Promise<Answer>((resolve) => {
          finish = resolve;
        }),
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider client={client} storage={createConsoleAuthStorage()}>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>,
    );
    let outcome = '';
    await act(async () => {
      void start().then((value) => {
        outcome = value;
      });
      await Promise.resolve();
    });
    // Only endLocal's own counter stops the call here: this fake signOut raises no event.
    if (signOutBy === 'endLocal') {
      await act(async () => {
        await latest.endLocal();
      });
    } else {
      act(() => {
        listeners[0]?.('SIGNED_OUT', null);
      });
    }
    // The server's answer arrives after the sign-out.
    await act(async () => {
      finish(late);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(outcome).toBe('failed');
    });
    expect(screen.getByText('no staff')).toBeTruthy();
    expect(latest.startedAt).toBeNull();
  });
});

describe('AuthProvider.endLocal (06 §4.4)', () => {
  it('signs out of this tab only, clears the verifiers, the query cache and who they were', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['staff-only'], { secret: 'x' });
    const { auth, clearVerifiers } = setup(
      {
        admin_whoami: OK(whoamiAnswer()),
        admin_session_start: OK({ started_at: '2026-12-17T08:00:00Z' }),
      },
      queryClient,
    );
    await act(async () => {
      await latest.startStaffSession();
    });
    await act(async () => {
      await latest.endLocal();
    });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(clearVerifiers).toHaveBeenCalled();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
    expect(screen.getByText('no staff')).toBeTruthy();
    expect(latest.startedAt).toBeNull();
  });

  it('forgets the staff member, the cache and the verifiers before the server answers', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['staff-only'], { secret: 'x' });
    const { auth, clearVerifiers } = setup(
      {
        admin_whoami: OK(whoamiAnswer()),
        admin_session_start: OK({ started_at: '2026-12-17T08:00:00Z' }),
      },
      queryClient,
    );
    await act(async () => {
      await latest.startStaffSession();
    });
    // A sign-out call that never answers: the tab must not keep what it holds meanwhile.
    auth.signOut.mockReturnValueOnce(new Promise(() => undefined) as never);
    await act(async () => {
      void latest.endLocal();
      await Promise.resolve();
    });
    expect(clearVerifiers).toHaveBeenCalled();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
    expect(screen.getByText('no staff')).toBeTruthy();
    expect(latest.startedAt).toBeNull();
  });

  it('clears again when the sign-out settles: data cached while it was pending is gone', async () => {
    const queryClient = new QueryClient();
    const { auth } = setup(
      {
        admin_whoami: OK(whoamiAnswer()),
        admin_session_start: OK({ started_at: '2026-12-17T08:00:00Z' }),
      },
      queryClient,
    );
    await act(async () => {
      await latest.startStaffSession();
    });
    let settle: () => void = () => undefined;
    auth.signOut.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        settle = resolve;
      }) as never,
    );
    await act(async () => {
      void latest.endLocal();
      await Promise.resolve();
    });
    queryClient.setQueryData(['member'], { name: 'refetched while waiting' });
    await act(async () => {
      settle();
      await Promise.resolve();
    });
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it('clears the query cache when the client reports a sign-out it did not start (another tab)', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['staff-only'], 1);
    const { listeners } = setup(
      {
        admin_whoami: OK(whoamiAnswer()),
        admin_session_start: OK({ started_at: '2026-12-17T08:00:00Z' }),
      },
      queryClient,
    );
    await act(async () => {
      await latest.startStaffSession();
    });
    act(() => {
      listeners[0]?.('SIGNED_OUT', null);
    });
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
    expect(latest.startedAt).toBeNull();
  });

  it('still clears everything when the sign-out call fails', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['staff-only'], 1);
    const { auth } = setup(
      {
        admin_whoami: OK(whoamiAnswer()),
        admin_session_start: OK({ started_at: '2026-12-17T08:00:00Z' }),
      },
      queryClient,
    );
    await act(async () => {
      await latest.startStaffSession();
    });
    auth.signOut.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      await latest.endLocal();
    });
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
    expect(screen.getByText('no staff')).toBeTruthy();
  });

  it("forgets the staff member when supabase-js reports SIGNED_OUT (a refresh that failed), reading only the event's name", async () => {
    const { listeners } = setup({
      admin_whoami: OK(whoamiAnswer()),
      admin_session_start: OK({ started_at: '2026-12-17T08:00:00Z' }),
    });
    await act(async () => {
      await latest.startStaffSession();
    });
    expect(screen.getByText(`staff ${USER_ID}`)).toBeTruthy();
    act(() => {
      // The payload is the provider's too: the provider never looks at it.
      listeners[0]?.('TOKEN_REFRESHED', { provider_token: 'p' });
    });
    expect(screen.getByText(`staff ${USER_ID}`)).toBeTruthy();
    act(() => {
      listeners[0]?.('SIGNED_OUT', null);
    });
    expect(screen.getByText('no staff')).toBeTruthy();
  });

  it('stops listening when it unmounts', () => {
    const { unsubscribe } = setup({});
    cleanup();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('useAuth', () => {
  it('refuses to run outside an AuthProvider', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow();
    error.mockRestore();
  });
});

describe('AuthProvider.beginMfa (06 §4.5)', () => {
  const factor = (id: string, factor_type: string, status: string): Factor => ({
    id,
    factor_type,
    status,
  });

  it('enrols a TOTP factor named "CoUSJ console" and hands over only the QR code, the secret and the id', async () => {
    const { auth } = setup({});
    await act(async () => {
      expect(await latest.beginMfa()).toEqual({
        kind: 'enroll',
        factorId: 'factor-new',
        qrCode: 'data:image/svg+xml;utf8,<svg/>',
        secret: 'SECRET-PLACEHOLDER',
      });
    });
    expect(auth.mfa.enroll).toHaveBeenCalledWith({
      factorType: 'totp',
      friendlyName: 'CoUSJ console',
    });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('asks for the code of a verified TOTP factor and enrols nothing', async () => {
    const { auth } = setup({});
    auth.mfa.listFactors.mockResolvedValueOnce({
      data: { all: [factor('phone-1', 'phone', 'verified'), factor('totp-1', 'totp', 'verified')] },
      error: null,
    });
    await act(async () => {
      expect(await latest.beginMfa()).toEqual({ kind: 'challenge', factorId: 'totp-1' });
    });
    expect(auth.mfa.enroll).not.toHaveBeenCalled();
    expect(auth.mfa.unenroll).not.toHaveBeenCalled();
  });

  it('removes unverified TOTP factors first, and leaves other kinds alone', async () => {
    const { auth } = setup({});
    auth.mfa.listFactors.mockResolvedValueOnce({
      data: {
        all: [
          factor('old-1', 'totp', 'unverified'),
          factor('p-1', 'phone', 'unverified'),
          factor('old-2', 'totp', 'unverified'),
        ],
      },
      error: null,
    });
    await act(async () => {
      expect((await latest.beginMfa()).kind).toBe('enroll');
    });
    expect(auth.mfa.unenroll.mock.calls).toEqual([
      [{ factorId: 'old-1' }],
      [{ factorId: 'old-2' }],
    ]);
  });

  it.each(['listFactors', 'unenroll', 'enroll'] as const)('fails when %s fails', async (step) => {
    const { auth } = setup({});
    auth.mfa.listFactors.mockResolvedValue({
      data: { all: [factor('old-1', 'totp', 'unverified')] },
      error: null,
    });
    auth.mfa[step].mockResolvedValue({ error: { name: 'AuthApiError' } } as never);
    await act(async () => {
      expect(await latest.beginMfa()).toEqual({ kind: 'failed' });
    });
  });

  it('fails when a call rejects', async () => {
    const { auth } = setup({});
    auth.mfa.listFactors.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      expect(await latest.beginMfa()).toEqual({ kind: 'failed' });
    });
  });
});

describe('AuthProvider.verifyMfa', () => {
  it('verifies the code against its factor and keeps nothing of the answer', async () => {
    const { auth } = setup({});
    await act(async () => {
      expect(await latest.verifyMfa('factor-1', '123456')).toBe('verified');
    });
    expect(auth.mfa.challengeAndVerify).toHaveBeenCalledWith({
      factorId: 'factor-1',
      code: '123456',
    });
    expect(JSON.stringify(latest)).not.toContain('token-placeholder');
  });

  it.each([
    ['mfa_verification_failed', 'rejected'],
    ['mfa_verification_rejected', 'rejected'],
    ['over_request_rate_limit', 'failed'],
    [undefined, 'failed'],
  ])('reads the error code %s as %s', async (code, outcome) => {
    const { auth } = setup({});
    auth.mfa.challengeAndVerify.mockResolvedValueOnce({
      data: { access_token: '' },
      error: { code },
    });
    await act(async () => {
      expect(await latest.verifyMfa('factor-1', '000000')).toBe(outcome);
    });
  });

  it('fails when the call rejects', async () => {
    const { auth } = setup({});
    auth.mfa.challengeAndVerify.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      expect(await latest.verifyMfa('factor-1', '000000')).toBe('failed');
    });
  });
});
