// M03 wired (05 §3.2 `auth/callback`, §6.1 step 5, S0-73; B24): when the phone hands the callback to the
// router (Android may, beside the browser's auth session; or the app restarted during sign-in), the route shows
// "Signing you in…" and completes the sign-in once with the URL's own parameters. Signed in, it goes where the
// gate's new state lands (the path is unguarded, so the gate would leave it there); refused or broken, it goes
// back to M02. The codes are fictitious.
import { act, screen, waitFor } from '@testing-library/react-native';
import type { BootState } from '../../boot/boot-machine';
import { renderWithI18n } from '../../../test/render';
import { STEP_UP_PROMPT, signIn } from '../sign-in';
import { CallbackRoute } from '../screens/CallbackRoute';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const mockAuth = {
  signInWithOAuth: jest.fn(),
  exchangeCodeForSession: jest.fn(() =>
    Promise.resolve({ data: { session: { access_token: 'a', refresh_token: 'r' } }, error: null }),
  ),
  getSession: jest.fn(() => Promise.resolve({ data: { session: null }, error: null })),
};
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({ auth: mockAuth }) }));

const mockScheme = { value: 'cousj-dev' as string | undefined };
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      // Read at import too, before this file's own lines have run.
      const known = mockScheme as typeof mockScheme | undefined;
      return { scheme: known === undefined ? 'cousj-dev' : known.value, extra: {} };
    },
  },
}));

let mockParams: Record<string, string | string[]> = {};
const mockReplace = jest.fn<undefined, [string]>();
const mockBack = jest.fn<undefined, []>();
const mockCanGoBack = { value: true };
const mockDismissTo = jest.fn<undefined, [unknown]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({
    replace: mockReplace,
    back: mockBack,
    canGoBack: () => mockCanGoBack.value,
    dismissTo: mockDismissTo,
  }),
}));

// The gate's state, which a test changes as the SIGNED_IN run would: the route re-renders with it.
const mockGate = {
  state: null as BootState | null,
  listeners: new Set<() => void>(),
  set(next: BootState) {
    mockGate.state = next;
    for (const listener of mockGate.listeners) listener();
  },
};
jest.mock('../../boot', () => {
  const { useSyncExternalStore } = jest.requireActual<typeof import('react')>('react');
  const subscribe = (listener: () => void) => {
    mockGate.listeners.add(listener);
    return () => mockGate.listeners.delete(listener);
  };
  return {
    ...jest.requireActual<object>('../../boot'),
    useBoot: () => ({
      state: useSyncExternalStore(subscribe, () => mockGate.state),
      retry: jest.fn(),
    }),
  };
});

const signedOut: BootState = {
  kind: 'signedOut',
  provider: 'keycloak',
  offline: false,
  reason: null,
};

beforeEach(() => {
  mockScheme.value = 'cousj-dev';
  mockGate.state = signedOut;
  mockReplace.mockClear();
  mockBack.mockClear();
  mockCanGoBack.value = true;
  mockDismissTo.mockClear();
  mockAuth.exchangeCodeForSession.mockClear();
});

describe('CallbackRoute: M03 completes the sign-in (05 §6.1 step 5)', () => {
  it('shows "Signing you in…", exchanges the code once, then goes where the new boot state lands', async () => {
    mockParams = { code: 'fixture-code-cb-1' };
    await renderWithI18n(<CallbackRoute />);
    expect(screen.getByText('Signing you in…')).toBeOnTheScreen();
    await waitFor(() =>
      expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('fixture-code-cb-1'),
    );
    // The gate still says signed out until SIGNED_IN's run answers: the route waits.
    expect(mockReplace).not.toHaveBeenCalled();
    await act(async () => {
      mockGate.set({ kind: 'needsOnboarding', offline: false });
      await Promise.resolve();
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/charter'));
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('a refused account goes back to M02 with the refusal, and nothing else of the link (S0-74)', async () => {
    mockParams = {
      error: 'access_denied',
      error_description: 'fixture words of the link',
      state: 'fixture-state',
    };
    await renderWithI18n(<CallbackRoute />);
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalled());
    // To the welcome page already in the stack, never a second one in front of it.
    expect(mockDismissTo.mock.calls).toEqual([
      [{ pathname: '/welcome', params: { answer: 'refused' } }],
    ]);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('a callback with no code, or two codes, goes back to M02 without an exchange', async () => {
    mockParams = {};
    const first = await renderWithI18n(<CallbackRoute />);
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/welcome'));
    await first.unmount();
    mockDismissTo.mockClear();
    mockParams = { code: ['fixture-a', 'fixture-b'] };
    await renderWithI18n(<CallbackRoute />);
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/welcome'));
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('a token in the callback (an implicit flow answer) is refused, never exchanged', async () => {
    mockParams = { access_token: 'fixture-token' };
    await renderWithI18n(<CallbackRoute />);
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/welcome'));
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('a build with no scheme goes back to M02 without an exchange', async () => {
    mockScheme.value = undefined;
    mockParams = { code: 'fixture-code-cb-2' };
    await renderWithI18n(<CallbackRoute />);
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/welcome'));
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  describe('with fake timers', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('signed in, but the gate still says signed out 10 s later: back to M02, never stuck on the splash', async () => {
      mockParams = { code: 'fixture-code-cb-3' };
      await renderWithI18n(<CallbackRoute />);
      await waitFor(() =>
        expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('fixture-code-cb-3'),
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(mockReplace).not.toHaveBeenCalled();
      expect(mockDismissTo).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(10_000);
        await Promise.resolve();
      });
      expect(mockDismissTo).toHaveBeenCalledWith('/welcome');
    });

    it('the gate moves on before 10 s: the member goes there and is not sent back to M02 later', async () => {
      mockParams = { code: 'fixture-code-cb-4' };
      await renderWithI18n(<CallbackRoute />);
      await waitFor(() =>
        expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('fixture-code-cb-4'),
      );
      await act(async () => {
        jest.advanceTimersByTime(5_000);
        mockGate.set({ kind: 'active', offline: false });
        await Promise.resolve();
      });
      await act(async () => {
        jest.advanceTimersByTime(10_000);
        await Promise.resolve();
      });
      expect(mockReplace.mock.calls).toEqual([['/']]);
      expect(mockDismissTo).not.toHaveBeenCalled();
    });
  });
});

describe('CallbackRoute during a step-up (05 §6.13; B43)', () => {
  // The member is signed in already and M61 waits for the provider's answer: when Android hands the link to the
  // router too, the route finishes the exchange (one code, one exchange) and returns to M61, not to the home page.
  async function openStepUp() {
    let close: (answer: { type: string }) => void = () => undefined;
    const pending = new Promise<{ type: string }>((resolve) => {
      close = resolve;
    });
    mockAuth.signInWithOAuth.mockResolvedValue({
      data: { url: 'https://idp.test/authorize' },
      error: null,
    });
    const running = signIn({
      auth: mockAuth as never,
      browser: { openAuthSessionAsync: () => pending },
      provider: 'keycloak',
      redirectTo: 'cousj-dev://auth/callback',
      ephemeral: false,
      prompt: STEP_UP_PROMPT,
    });
    await Promise.resolve();
    return {
      close: () => {
        close({ type: 'cancel' });
        return running;
      },
    };
  }

  it('exchanges the code although a session exists, then goes back to the page that asked, not home', async () => {
    mockAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'old' } },
      error: null,
    } as never);
    mockGate.state = { kind: 'active', offline: false };
    const stepUp = await openStepUp();
    mockParams = { code: 'fixture-code-cb-step-up' };
    await renderWithI18n(<CallbackRoute />);
    await waitFor(() =>
      expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('fixture-code-cb-step-up'),
    );
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockReplace).not.toHaveBeenCalled();
    await stepUp.close();
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  });

  it('with nothing to go back to, it opens M61 again', async () => {
    mockAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'old' } },
      error: null,
    } as never);
    mockGate.state = { kind: 'active', offline: false };
    mockCanGoBack.value = false;
    const stepUp = await openStepUp();
    mockParams = { code: 'fixture-code-cb-step-up-2' };
    await renderWithI18n(<CallbackRoute />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/privacy/delete'));
    expect(mockBack).not.toHaveBeenCalled();
    await stepUp.close();
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  });

  it('a refused callback while the member is signed in goes back too, though the step-up has settled already', async () => {
    // signIn settles in microtasks for a callback that needs no network (access_denied), before the route's effect.
    mockAuth.getSession.mockResolvedValue({
      data: { session: { access_token: 'old' } },
      error: null,
    } as never);
    mockGate.state = { kind: 'active', offline: false };
    mockParams = { error: 'access_denied' };
    await renderWithI18n(<CallbackRoute />);
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockReplace).not.toHaveBeenCalled();
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  });

  it('a refused callback whose session cannot be read leaves for the welcome page with the refusal, not the splash', async () => {
    mockAuth.getSession.mockRejectedValue(new Error('secure store unreadable'));
    mockGate.state = { kind: 'signedOut' } as never;
    mockParams = { error: 'access_denied' };
    await renderWithI18n(<CallbackRoute />);
    await waitFor(() =>
      expect(mockDismissTo).toHaveBeenCalledWith({
        pathname: '/welcome',
        params: { answer: 'refused' },
      }),
    );
    expect(mockBack).not.toHaveBeenCalled();
    mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  });

  it('a refused callback whose session read never answers still leaves after a short wait', async () => {
    jest.useFakeTimers();
    try {
      mockAuth.getSession.mockReturnValue(new Promise(() => undefined) as never);
      mockGate.state = { kind: 'signedOut' } as never;
      mockParams = { error: 'access_denied' };
      await renderWithI18n(<CallbackRoute />);
      expect(mockDismissTo).not.toHaveBeenCalled();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(3000);
      });
      expect(mockDismissTo).toHaveBeenCalledWith({
        pathname: '/welcome',
        params: { answer: 'refused' },
      });
    } finally {
      jest.useRealTimers();
      mockAuth.getSession.mockReset();
      mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    }
  });
});
