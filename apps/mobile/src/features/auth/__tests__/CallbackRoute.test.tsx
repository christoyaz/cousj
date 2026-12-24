// M03 wired (05 §3.2 `auth/callback`, §6.1 step 5, S0-73; B24): when the phone hands the callback to the
// router (Android may, beside the browser's auth session; or the app restarted during sign-in), the route shows
// "Signing you in…" and completes the sign-in once with the URL's own parameters. Signed in, it goes where the
// gate's new state lands (the path is unguarded, so the gate would leave it there); refused or broken, it goes
// back to M02. The codes are fictitious.
import { act, screen, waitFor } from '@testing-library/react-native';
import type { BootState } from '../../boot/boot-machine';
import { renderWithI18n } from '../../../test/render';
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
const mockDismissTo = jest.fn<undefined, [unknown]>();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ replace: mockReplace, dismissTo: mockDismissTo }),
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
