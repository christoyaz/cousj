// The ports of M61's flow, the real file (delete-account-ports.ts; B43): the step-up asks the provider's login prompt
// for the provider the public config names, maps a backed-out sign-in to "cancelled", and refuses a sign-in that made
// another account the member's (05 §6.13 step 2): that session stays on this phone (the page offers its Sign out button) and nothing is requested for
// it. The data is fictitious.
import { deleteAccountDeps } from '../delete-account-ports';

const A = '5b000000-0000-4000-8000-00000000000a';
const B = '5b000000-0000-4000-8000-00000000000b';

let mockUser: string | null;
const mockGetSession = jest.fn(() =>
  Promise.resolve({ data: { session: mockUser === null ? null : { user: { id: mockUser } } } }),
);
const mockRpc = jest.fn();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({ auth: { getSession: mockGetSession }, rpc: mockRpc }),
}));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));

const mockSignIn = jest.fn();
const mockBuild = jest.fn<{ redirectTo: string; ephemeral: boolean } | null, []>();
jest.mock('../../auth', () => ({
  STEP_UP_PROMPT: 'login',
  signIn: (deps: unknown): Promise<unknown> => mockSignIn(deps) as Promise<unknown>,
  signInBuild: () => mockBuild(),
}));
const mockConfig = jest.fn<Promise<{ provider: string } | null>, []>();
jest.mock('../../boot', () => ({ readPublicConfig: () => mockConfig() }));
const mockSignOut = jest.fn<Promise<void>, []>();
jest.mock('../../restricted', () => ({ signOutHere: () => mockSignOut() }));

beforeEach(() => {
  mockUser = A;
  mockGetSession.mockClear();
  mockRpc.mockReset();
  mockSignIn.mockReset().mockImplementation(() => {
    mockUser = A;
    return Promise.resolve({ kind: 'signedIn' });
  });
  mockBuild
    .mockReset()
    .mockReturnValue({ redirectTo: 'cousj-dev://auth/callback', ephemeral: false });
  mockConfig.mockReset().mockResolvedValue({ provider: 'keycloak' });
  mockSignOut.mockReset().mockResolvedValue(undefined);
});

describe('deleteAccountDeps(() => A).stepUp', () => {
  it("signs in with the login prompt, for the configured provider and the build's callback", async () => {
    expect(await deleteAccountDeps(() => A).stepUp()).toEqual({ kind: 'signedIn' });
    expect(mockSignIn).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'keycloak',
        redirectTo: 'cousj-dev://auth/callback',
        ephemeral: false,
        prompt: 'login',
      }),
    );
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('maps a backed-out sign-in to cancelled', async () => {
    mockSignIn.mockResolvedValue({ kind: 'failed', error: { code: 'auth.cancelled' } });
    expect(await deleteAccountDeps(() => A).stepUp()).toEqual({ kind: 'cancelled' });
  });

  it('maps a network failure and any other failure to failed', async () => {
    mockSignIn.mockResolvedValue({ kind: 'failed', error: { code: 'network' } });
    expect(await deleteAccountDeps(() => A).stepUp()).toMatchObject({
      kind: 'failed',
      error: { code: 'network' },
    });
    mockSignIn.mockResolvedValue({ kind: 'failed', error: { code: 'not_eligible' } });
    expect(await deleteAccountDeps(() => A).stepUp()).toMatchObject({
      kind: 'failed',
      error: { code: 'unknown' },
    });
  });

  it('fails without opening a browser when the provider or the build is not known', async () => {
    mockConfig.mockResolvedValue(null);
    expect(await deleteAccountDeps(() => A).stepUp()).toMatchObject({ kind: 'failed' });
    mockConfig.mockResolvedValue({ provider: 'keycloak' });
    mockBuild.mockReturnValue(null);
    expect(await deleteAccountDeps(() => A).stepUp()).toMatchObject({ kind: 'failed' });
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('reports another account that signed in, and ends nothing itself (the page shows why, then signs out)', async () => {
    mockSignIn.mockImplementation(() => {
      mockUser = B;
      return Promise.resolve({ kind: 'signedIn' });
    });
    expect(await deleteAccountDeps(() => A).stepUp()).toEqual({ kind: 'differentAccount' });
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('reports another account even when the sign-in itself says it failed', async () => {
    mockSignIn.mockImplementation(() => {
      mockUser = B;
      return Promise.resolve({ kind: 'failed', error: { code: 'unknown' } });
    });
    expect(await deleteAccountDeps(() => A).stepUp()).toEqual({ kind: 'differentAccount' });
  });

  it('opens no browser when another account than the shown one is signed in already', async () => {
    mockUser = B;
    expect(await deleteAccountDeps(() => A).stepUp()).toEqual({ kind: 'differentAccount' });
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('refuses a step-up that leaves no session, or started with none', async () => {
    mockSignIn.mockImplementation(() => {
      mockUser = null;
      return Promise.resolve({ kind: 'signedIn' });
    });
    expect(await deleteAccountDeps(() => A).stepUp()).toMatchObject({ kind: 'failed' });
    mockUser = null;
    mockSignIn.mockClear();
    expect(await deleteAccountDeps(() => A).stepUp()).toMatchObject({ kind: 'failed' });
    expect(mockSignIn).not.toHaveBeenCalled();
  });
});

describe('deleteAccountDeps(() => A).wipe', () => {
  it("is the phone's Sign out", async () => {
    await deleteAccountDeps(() => A).wipe();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });
});

describe('deleteAccountDeps(() => A).request', () => {
  const OK = {
    requested_at: '2026-12-24T09:00:00+00:00',
    due_at: '2027-01-03T09:00:00+00:00',
    blockers: [],
  };
  const answer = (data: unknown, error: unknown = null) => ({
    abortSignal: (signal: AbortSignal) => {
      expect(signal).toBeInstanceOf(AbortSignal);
      return Promise.resolve({ data, error, status: error === null ? 200 : 400 });
    },
  });

  it('calls request_account_deletion with a time limit and parses the answer', async () => {
    mockRpc.mockReturnValue(answer(OK));
    const result = await deleteAccountDeps(() => A).request();
    expect(mockRpc).toHaveBeenCalledWith('request_account_deletion');
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ dueAt: '2027-01-03T09:00:00+00:00' });
  });

  it('turns a throw into an unknown error, and a transport answer through the same parser', async () => {
    mockRpc.mockImplementation(() => {
      throw new Error('boom');
    });
    expect(await deleteAccountDeps(() => A).request()).toEqual({
      data: null,
      error: { code: 'unknown', params: {}, hint: null },
    });
  });

  it('asks nothing when the session holds another account than the one that started the flow, even after a failed step-up', async () => {
    const deps = deleteAccountDeps(() => A);
    mockRpc.mockReturnValue(answer(OK));
    await deps.request();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    mockUser = B; // the step-up signed another account in, and its own check could not read the session
    expect(await deps.request()).toMatchObject({ data: null, error: { code: 'unknown' } });
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('asks nothing for an account other than the one whose e-mail is shown, even when no request came before (a reopened page)', async () => {
    mockUser = B; // the step-up of an earlier visit landed as B; this visit shows A's profile
    mockRpc.mockReturnValue(answer(OK));
    expect(await deleteAccountDeps(() => A).request()).toMatchObject({
      data: null,
      error: { code: 'unknown' },
    });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('asks nothing while the shown account is not known yet', async () => {
    mockRpc.mockReturnValue(answer(OK));
    expect(await deleteAccountDeps(() => null).request()).toMatchObject({ data: null });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('asks nothing when there is no session', async () => {
    mockUser = null;
    expect(await deleteAccountDeps(() => A).request()).toMatchObject({
      data: null,
      error: { code: 'network' },
    });
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
