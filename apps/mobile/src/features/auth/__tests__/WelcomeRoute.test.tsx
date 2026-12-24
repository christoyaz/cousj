// M02 wired (05 M02 as amended by S0-73..S0-76, §6.1 steps 3–6; B24): what the `(auth)/welcome` route shows.
// The boot gate's signed-out state gives the provider, the offline flag and the session-ended reason; Sign in
// runs features/auth/sign-in.ts's signIn with the app's client, the system browser's auth session, the build's
// callback `<scheme>://auth/callback` and, in the e2e build only, an ephemeral session. The button is busy
// until the answer and a second tap is ignored; the answer becomes M02's state (cancelled, refused, offline,
// S-ERR); signed in, M03's "Signing you in…" shows until the gate moves on. Offline, the page checks again
// every 10 s and when the app comes back to the front. The codes and URLs are fictitious.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import type { BootState } from '../../boot/boot-machine';
import { setConnection } from '../../../lib/connection';
import { renderWithI18n } from '../../../test/render';
import { WelcomeRoute } from '../screens/WelcomeRoute';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const AUTHORIZE = 'https://auth.cousj.test/auth/v1/authorize?provider=keycloak';
const mockAuth = {
  signInWithOAuth: jest.fn(() => Promise.resolve({ data: { url: AUTHORIZE }, error: null })),
  exchangeCodeForSession: jest.fn(() =>
    Promise.resolve({ data: { session: { access_token: 'a', refresh_token: 'r' } }, error: null }),
  ),
  getSession: jest.fn(() => Promise.resolve({ data: { session: null }, error: null })),
};
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({ auth: mockAuth }) }));

type BrowserAnswer = { type: string; url?: string };
const mockOpen = jest.fn<
  Promise<BrowserAnswer>,
  [string, string, { preferEphemeralSession: boolean }]
>();
jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: (...args: [string, string, { preferEphemeralSession: boolean }]) =>
    mockOpen(...args),
}));

const mockBuild = { scheme: 'cousj-dev', appEnv: 'development' };
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      // Read at import too (expo-linking), before this file's own lines have run.
      const build = (mockBuild as typeof mockBuild | undefined) ?? {
        scheme: 'cousj-dev',
        appEnv: 'development',
      };
      return { scheme: build.scheme, extra: { appEnv: build.appEnv } };
    },
  },
}));

const mockPush = jest.fn();
const mockSetParams = jest.fn();
let mockParams: Record<string, string | string[]> = {};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, setParams: mockSetParams }),
  useLocalSearchParams: () => mockParams,
}));

let mockBoot: BootState | null = null;
const mockRetry = jest.fn(() => Promise.resolve(mockBoot));
jest.mock('../../boot', () => ({
  ...jest.requireActual<object>('../../boot'),
  useBoot: () => ({ state: mockBoot, retry: mockRetry }),
}));

const BUTTON = 'Sign in with your USJ account';
const REDIRECT = 'cousj-dev://auth/callback';
const button = () => screen.getByRole('button', { name: BUTTON });
const signedOut = (over: Partial<Extract<BootState, { kind: 'signedOut' }>> = {}): BootState => ({
  kind: 'signedOut',
  provider: 'keycloak',
  offline: false,
  reason: null,
  ...over,
});

beforeEach(() => {
  mockBoot = signedOut();
  mockBuild.appEnv = 'development';
  mockParams = {};
  mockSetParams.mockClear();
  mockOpen.mockReset();
  mockRetry.mockClear();
  mockAuth.signInWithOAuth.mockClear();
  mockAuth.exchangeCodeForSession.mockClear();
});

describe('WelcomeRoute: M02 wired to the sign-in (05 §6.1)', () => {
  it('opens the provider in the system browser, with the build callback and no ephemeral session', async () => {
    mockOpen.mockResolvedValue({ type: 'cancel' });
    await renderWithI18n(<WelcomeRoute />);
    await fireEvent.press(button());
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'keycloak',
        options: expect.objectContaining({ redirectTo: REDIRECT }) as unknown,
      }),
    );
    expect(mockOpen).toHaveBeenCalledWith(AUTHORIZE, REDIRECT, { preferEphemeralSession: false });
  });

  it('the e2e build asks for an ephemeral browser session', async () => {
    mockBuild.appEnv = 'e2e';
    mockOpen.mockResolvedValue({ type: 'cancel' });
    await renderWithI18n(<WelcomeRoute />);
    await fireEvent.press(button());
    expect(mockOpen).toHaveBeenCalledWith(AUTHORIZE, REDIRECT, { preferEphemeralSession: true });
  });

  it('is busy until the answer, and a second tap is ignored', async () => {
    let answer: (value: BrowserAnswer) => void = () => undefined;
    mockOpen.mockReturnValue(
      new Promise<BrowserAnswer>((resolve) => {
        answer = resolve;
      }),
    );
    await renderWithI18n(<WelcomeRoute />);
    await fireEvent.press(button());
    expect(button()).toBeBusy();
    await fireEvent.press(button());
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer({ type: 'cancel' });
      await Promise.resolve();
    });
    expect(await screen.findByText('Sign-in was cancelled. You can try again.')).toBeOnTheScreen();
    expect(button()).not.toBeBusy();
  });

  it('a refused account is back on M02 with the error box, and the button signs in again', async () => {
    mockOpen.mockResolvedValue({ type: 'success', url: `${REDIRECT}?error=access_denied` });
    await renderWithI18n(<WelcomeRoute />);
    await fireEvent.press(button());
    expect(await screen.findByText("This account can't use CoUSJ.")).toBeOnTheScreen();
    expect(mockAuth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(button()).toBeEnabled();
  });

  it('signed in: the code is exchanged and "Signing you in…" shows until the gate moves on', async () => {
    mockOpen.mockResolvedValue({ type: 'success', url: `${REDIRECT}?code=fixture-code-1` });
    await renderWithI18n(<WelcomeRoute />);
    await fireEvent.press(button());
    expect(await screen.findByText('Signing you in…')).toBeOnTheScreen();
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledWith('fixture-code-1');
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
  });

  it('back from the browser, "Signing you in…" shows while the code is exchanged, once (S0-73)', async () => {
    let finish: () => void = () => undefined;
    mockOpen.mockResolvedValue({ type: 'success', url: `${REDIRECT}?code=fixture-code-slow` });
    mockAuth.exchangeCodeForSession.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              data: { session: { access_token: 'a', refresh_token: 'r' } },
              error: null,
            });
        }),
    );
    await renderWithI18n(<WelcomeRoute />);
    await fireEvent.press(button());
    await waitFor(() => expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Signing you in…')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(screen.getByText('Signing you in…')).toBeOnTheScreen();
    expect(mockAuth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  describe("the callback route's answer (05 M03, S0-74)", () => {
    const REFUSED = "This account can't use CoUSJ.";

    it('refused shows the red box, and Sign in clears it from the page', async () => {
      mockParams = { answer: 'refused' };
      mockOpen.mockResolvedValue({ type: 'cancel' });
      await renderWithI18n(<WelcomeRoute />);
      expect(screen.getByText(REFUSED)).toBeOnTheScreen();
      expect(button()).toBeEnabled();
      await fireEvent.press(button());
      expect(mockSetParams).toHaveBeenCalledWith({ answer: undefined });
    });

    it('stands over the cancelled line, when the browser only says that it closed', async () => {
      mockOpen.mockImplementation(() => {
        mockParams = { answer: 'refused' };
        return Promise.resolve({ type: 'dismiss' });
      });
      await renderWithI18n(<WelcomeRoute />);
      await fireEvent.press(button());
      expect(await screen.findByText(REFUSED)).toBeOnTheScreen();
    });

    it.each([['not_eligible'], ['Refused'], ['<b>fixture</b>'], [['refused', 'refused']]])(
      'any other value (%j) changes nothing and is never shown',
      async (answer) => {
        mockParams = { answer };
        await renderWithI18n(<WelcomeRoute />);
        expect(screen.queryByText(REFUSED)).toBeNull();
        expect(screen.queryByText(/fixture/)).toBeNull();
        expect(screen.getByText('Only USJ members can see and offer rides.')).toBeOnTheScreen();
      },
    );

    it('a signed-in member who opens such a link sees no red box while the gate moves them on', async () => {
      mockParams = { answer: 'refused' };
      mockBoot = { kind: 'active', offline: false };
      await renderWithI18n(<WelcomeRoute />);
      expect(screen.queryByText(REFUSED)).toBeNull();
    });
  });

  it('an IdP or Auth error has Get help, which opens M67 (B26)', async () => {
    mockOpen.mockResolvedValue({ type: 'success', url: `${REDIRECT}?error=server_error` });
    await renderWithI18n(<WelcomeRoute />);
    await fireEvent.press(button());
    await fireEvent.press(await screen.findByRole('button', { name: 'Get help' }));
    expect(mockPush).toHaveBeenLastCalledWith('/help');
  });

  it('an IdP or Auth error is S-ERR whose Try again signs in again', async () => {
    mockOpen.mockResolvedValue({ type: 'success', url: `${REDIRECT}?error=server_error` });
    await renderWithI18n(<WelcomeRoute />);
    await fireEvent.press(button());
    const tryAgain = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText(/contact help with code M02/)).toBeOnTheScreen();
    mockOpen.mockResolvedValue({ type: 'cancel' });
    await fireEvent.press(tryAgain);
    expect(mockOpen).toHaveBeenCalledTimes(2);
  });

  it("the gate's session-ended reason shows under the button", async () => {
    mockBoot = signedOut({ reason: 'auth.session_expired' });
    await renderWithI18n(<WelcomeRoute />);
    expect(screen.getByText('Your session ended. Please sign in again.')).toBeOnTheScreen();
    expect(button()).toBeEnabled();
  });

  describe('offline', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(async () => {
      jest.useRealTimers();
      await act(() => setConnection({ offline: false }));
    });

    it('no network on Sign in: the offline strip and the greyed button, enabled again 10 s later', async () => {
      const offline = Object.assign(new Error('Failed to fetch'), {
        name: 'AuthRetryableFetchError',
        status: 0,
      });
      mockAuth.signInWithOAuth.mockImplementationOnce(() =>
        Promise.resolve({ data: { url: '' }, error: offline } as never),
      );
      await renderWithI18n(<WelcomeRoute />);
      await fireEvent.press(button());
      expect(await screen.findByText("You're offline.")).toBeOnTheScreen();
      expect(screen.getByText('Sign-in needs an internet connection.')).toBeOnTheScreen();
      expect(button()).toBeDisabled();
      await act(async () => {
        jest.advanceTimersByTime(10_000);
        await Promise.resolve();
      });
      expect(button()).toBeEnabled();
      expect(screen.queryByText("You're offline.")).toBeNull();
    });

    it('signed in, but the gate still says signed out 10 s later: S-ERR with Try again, never stuck on the splash', async () => {
      mockOpen.mockResolvedValue({ type: 'success', url: `${REDIRECT}?code=fixture-code-2` });
      await renderWithI18n(<WelcomeRoute />);
      await fireEvent.press(button());
      expect(await screen.findByText('Signing you in…')).toBeOnTheScreen();
      await act(async () => {
        jest.advanceTimersByTime(10_000);
        await Promise.resolve();
      });
      expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
      expect(screen.getByText(/contact help with code M02/)).toBeOnTheScreen();
    });

    it('the app learns it is offline while the page is up: the strip, the greyed button and the reason', async () => {
      await renderWithI18n(<WelcomeRoute />);
      expect(button()).toBeEnabled();
      await act(() => setConnection({ offline: true }));
      expect(screen.getByText("You're offline.")).toBeOnTheScreen();
      expect(screen.getByText('Sign-in needs an internet connection.')).toBeOnTheScreen();
      expect(button()).toBeDisabled();
      await act(() => setConnection({ offline: false }));
      expect(button()).toBeEnabled();
    });

    it('back from the browser, an exchange with no answer ends after 15 s with the offline strip (05 §9.1)', async () => {
      mockAuth.exchangeCodeForSession.mockImplementationOnce(() => new Promise(() => undefined));
      mockOpen.mockResolvedValue({ type: 'success', url: `${REDIRECT}?code=fixture-code-9` });
      await renderWithI18n(<WelcomeRoute />);
      await fireEvent.press(button());
      expect(await screen.findByText('Signing you in…')).toBeOnTheScreen();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(14_999);
      });
      expect(screen.getByText('Signing you in…')).toBeOnTheScreen();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(screen.queryByText('Signing you in…')).toBeNull();
      expect(screen.getByText("You're offline.")).toBeOnTheScreen();
      // The page's own recheck gives the button back.
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
      expect(button()).toBeEnabled();
    });

    it('the gate found no network (no provider): the page asks the gate again every 10 s and on return to the front', async () => {
      mockBoot = signedOut({ provider: null, offline: true });
      let change: ((status: AppStateStatus) => void) | undefined;
      const listen = jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((_type, handler) => {
          change = handler;
          return { remove: jest.fn() };
        });
      await renderWithI18n(<WelcomeRoute />);
      expect(screen.getByText("You're offline.")).toBeOnTheScreen();
      expect(button()).toBeDisabled();
      await act(async () => {
        jest.advanceTimersByTime(10_000);
        await Promise.resolve();
      });
      expect(mockRetry).toHaveBeenCalledTimes(1);
      await act(async () => {
        change?.('active');
        await Promise.resolve();
      });
      expect(mockRetry).toHaveBeenCalledTimes(2);
      listen.mockRestore();
    });
  });
});
