// A refused account (05 M02 as amended by S0-74: `not_eligible`, or `access_denied` on the callback) lands
// on M02 with the red box "This account can't use CoUSJ.". On Android the callback link reaches the router too
// (M03), beside the browser's auth session; and the app may have been restarted during the sign-in.
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { router } from 'expo-router';
import RootLayout from '../app/_layout';
import Welcome from '../app/(auth)/welcome';
import Callback from '../app/auth/callback';
import NotFound from '../app/+not-found';
import { config, fakeBootClient, none, ok } from '../features/boot/__tests__/boot-fakes';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { scheme: 'cousj-dev', extra: { appEnv: 'development' } } },
}));
jest.mock('../lib/buildInfo', () => ({
  getBuildInfo: () => ({ version: '1.0.0', build: '7', commit: 'abc1234', environment: 'test' }),
}));
let mockAnswer: (value: { type: string; url?: string }) => void = () => undefined;
jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: () =>
    new Promise((resolve) => {
      mockAnswer = resolve;
    }),
}));
const mockRpc = jest.fn((name: string) => ({
  abortSignal: () => Promise.resolve(name === 'get_public_config' ? ok(config()) : ok(null)),
}));
const mockExchange = jest.fn();
const mockGateAuth = fakeBootClient(none).client.auth;
jest.mock('../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: mockRpc,
    auth: {
      ...mockGateAuth,
      signInWithOAuth: () =>
        Promise.resolve({ data: { url: 'https://auth.cousj.test/authorize' }, error: null }),
      exchangeCodeForSession: mockExchange,
    },
  }),
}));

const routes = {
  _layout: RootLayout,
  '(auth)/welcome': Welcome,
  'auth/callback': Callback,
  '+not-found': NotFound,
};
const REFUSED = "This account can't use CoUSJ.";
const settle = () =>
  act(async () => {
    // renderRouter runs on fake timers.
    await jest.advanceTimersByTimeAsync(50);
  });

describe('a refused account sees the red box on M02 (S0-74)', () => {
  it('the app was restarted during sign-in: only the route gets the callback', async () => {
    const rendered = renderRouter(routes, { initialUrl: '/auth/callback?error=access_denied' });
    await Promise.resolve(rendered);
    await waitFor(() => expect(rendered.getPathname()).toBe('/welcome'));
    await settle();
    expect(screen.getByText(REFUSED)).toBeOnTheScreen();
  });

  it('a crafted link shows none of its own words, and exchanges nothing', async () => {
    const rendered = renderRouter(routes, {
      initialUrl:
        '/auth/callback?error=access_denied&error_description=fixture-words&answer=fixture-answer',
    });
    await Promise.resolve(rendered);
    await waitFor(() => expect(rendered.getPathname()).toBe('/welcome'));
    await settle();
    expect(rendered.getSearchParams()).toEqual({ answer: 'refused' });
    expect(screen.queryByText(/fixture/)).toBeNull();
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it('the app is still running: the router and the auth session both get the callback', async () => {
    const rendered = renderRouter(routes, { initialUrl: '/' });
    await Promise.resolve(rendered);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Sign in with your USJ account' }),
    );
    await settle();
    await act(async () => {
      router.push('/auth/callback?error=access_denied');
      mockAnswer({ type: 'success', url: 'cousj-dev://auth/callback?error=access_denied' });
      await Promise.resolve();
    });
    await waitFor(() => expect(rendered.getPathname()).toBe('/welcome'));
    await settle();
    // The page in front is the last one drawn in the stack.
    const pages = screen.getAllByTestId('welcome.page', { includeHiddenElements: true });
    const front = pages[pages.length - 1];
    if (front === undefined) throw new Error('no welcome page');
    expect(within(front).getByText(REFUSED)).toBeOnTheScreen();
    expect(pages).toHaveLength(1);
  });
});
