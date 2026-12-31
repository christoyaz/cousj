// The early renderRouter test of research 13 (BUILD-STEPS B04): expo-router's SDK 57 helper renders
// the real route files.
import { type Theme, useTheme } from 'expo-router';
import { tokens } from '@cousj/design-tokens';
import {
  cleanup,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
  within,
} from 'expo-router/testing-library';
import { Platform, View } from 'react-native';
import TabsLayout from '../app/(app)/(tabs)/_layout';
import Chats from '../app/(app)/(tabs)/chats';
import ChatsLayout from '../app/(app)/(tabs)/chats/_layout';
import Home from '../app/(app)/(tabs)/index';
import Profile from '../app/(app)/(tabs)/profile';
import ProfileLayout from '../app/(app)/(tabs)/profile/_layout';
import Requests from '../app/(app)/(tabs)/requests';
import RequestsLayout from '../app/(app)/(tabs)/requests/_layout';
import Trips from '../app/(app)/(tabs)/trips';
import TripsLayout from '../app/(app)/(tabs)/trips/_layout';
import Notifications from '../app/(app)/notifications';
import Pin from '../app/(app)/pin';
import Request from '../app/(app)/request/[requestId]';
import About from '../app/(app)/settings/about';
import Help from '../app/(public)/help';
import NotFound from '../app/+not-found';
import RootLayout from '../app/_layout';
import { fakeBootClient, none, online, present } from '../features/boot/__tests__/boot-fakes';
import { nativeHeader } from '../test/native-header';
import SignedOut from '../app/auth/signed-out';
import { cousjTheme, useAppTheme, type AppTheme } from '../theme/theme';

// The shell registers push at each boot (B25): a registrar that does nothing here (test/push-stub.ts).
jest.mock(
  '../lib/push-native',
  () => jest.requireActual<{ pushNativeStub: object }>('../test/push-stub').pushNativeStub,
);

// The not-found route loads the boot barrel, whose gate reaches AsyncStorage (the account_state_cache and the
// session store): its own Jest stand-in, as the storage suites use (its native module is absent under Jest).
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// M17 draws the map: a plain View stands in for the library's native module.
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Map: (props: Record<string, unknown>) => <View testID="maplibre-map" {...props} />,
    Camera: () => <View testID="maplibre-camera" />,
    UserLocation: () => <View testID="maplibre-user-location" />,
    LocationManager: { requestPermissions: jest.fn() },
  };
});
jest.mock('../lib/buildInfo', () => ({
  getBuildInfo: () => ({ version: '1.0.0', build: '7', commit: 'abc1234', environment: 'test' }),
}));
// The root layout's boot gate makes the app's client (05 §3.1): here the boot fakes' client of an active
// member, so the gate keeps every path these tests open (boot-layout.test.tsx checks the gate itself). Since B36
// part 4b, M12 reads list_my_trips: this member has no trip, so /trips shows its empty line.
jest.mock('../lib/supabase', () => ({
  ...jest.requireActual<object>('../lib/supabase'),
  getSupabase: () => withNoChatsOrTrips(mockBoot().client),
}));
// M14 reads `list_conversations` (B35 3b), M12 `list_my_trips` (B36 4b) and M13 `list_ride_requests` (B33): the
// member of these tests has no chat, no trip and no request or request pin, so each answers [].
// M29 reads `get_ride_request`: this member has no request, so the server's one answer is not_found.
const NOT_FOUND = {
  data: null,
  error: { code: 'PT404', message: 'not_found', details: null, hint: 'errors.not_found' },
  status: 404,
};
const withNoChatsOrTrips = <C extends object>(client: C): C => {
  const { rpc } = client as unknown as { rpc: (name: string) => unknown };
  return {
    ...client,
    rpc: (name: string) =>
      name === 'list_conversations' ||
      name === 'list_my_trips' ||
      name === 'list_ride_requests' ||
      name === 'list_my_passenger_requests'
        ? { abortSignal: () => Promise.resolve({ data: [], error: null, status: 200 }) }
        : name === 'get_ride_request'
          ? { abortSignal: () => Promise.resolve(NOT_FOUND) }
          : rpc(name),
  };
};
let mockSession = present;
const mockBoot = () => fakeBootClient(mockSession, online());

// The routes are rendered as Android, where the tab bar is found by role and name: jest-expo resolves
// AppTabs.ios.tsx (NativeTabs, no roles in Jest; its host props are AppTabs.ios.test.tsx's), so the
// Android file stands in for it here (ADR 0011).
jest.mock('../ui/AppTabs', () => jest.requireActual<Record<string, unknown>>('../ui/AppTabs.tsx'));

const { sys } = tokens.color;

/** The real route files of 05 §3.2 built so far (B25: the tabs, each titled tab in its own stack). */
const ROUTES = {
  _layout: RootLayout,
  '(app)/(tabs)/_layout': TabsLayout,
  '(app)/(tabs)/index': Home,
  '(app)/(tabs)/trips/_layout': TripsLayout,
  '(app)/(tabs)/trips/index': Trips,
  '(app)/(tabs)/requests/_layout': RequestsLayout,
  '(app)/(tabs)/requests/index': Requests,
  '(app)/(tabs)/chats/_layout': ChatsLayout,
  '(app)/(tabs)/chats/index': Chats,
  '(app)/(tabs)/profile/_layout': ProfileLayout,
  '(app)/(tabs)/profile/index': Profile,
  '(app)/settings/about': About,
  '(public)/help': Help,
  '(app)/notifications': Notifications,
  '(app)/pin': Pin,
  '(app)/request/[requestId]': Request,
  '(app)/find/index': () => <View testID="find-stub" />,
};

// The build's values as the root layout reads them at boot (B08b): good, unless a test says otherwise.
let mockBuildEnv: { ok: boolean } = { ok: true };
jest.mock('../lib/build-env', () => ({ readBuildEnv: () => mockBuildEnv }));
beforeEach(() => {
  mockBuildEnv = { ok: true };
  mockSession = present;
});

describe('the routes (05 §3.2)', () => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', 'android'));
  // Unmount while still Android: Paper removes its Android keyboard listeners by the platform it reads then.
  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  it('open on the Home tab, under the five tabs, where an active member lands (B25; was the About stub)', async () => {
    // Research 13's trap: in SDK 57, renderRouter returns React Native Testing Library 14's render
    // promise with expo-router's helpers (getPathname) attached to it, so keep it and await it.
    const rendered = renderRouter(ROUTES, { initialUrl: '/' });
    await Promise.resolve(rendered);
    expect(await screen.findByTestId('home-page')).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/');
    expect(screen.getAllByRole('tab')).toHaveLength(5);
    for (const name of ['Trips', 'Requests', 'Chats', 'Profile']) {
      expect(screen.getByRole('tab', { name, selected: false })).toBeOnTheScreen();
    }
    expect(screen.getByRole('tab', { name: 'Home', selected: true })).toBeOnTheScreen();
  });

  it('still reach the About stub', async () => {
    const rendered = renderRouter(ROUTES, { initialUrl: '/settings/about' });
    await Promise.resolve(rendered);
    expect(await screen.findByRole('header', { name: 'About' })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/settings/about');
  });

  // M67 (B26): (public)/help, reached at /help from every state (05 §3.1), titled Help & contact.
  it('reach M67 Help & contact at /help', async () => {
    const rendered = renderRouter(ROUTES, { initialUrl: '/help' });
    await Promise.resolve(rendered);
    expect(await screen.findByTestId('help')).toBeOnTheScreen();
    expect(screen.getByText('Help & contact')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'How does a ride work?' })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/help');
  });

  it('reach M17 at /pin; a link without its campus is told as not valid', async () => {
    const rendered = renderRouter(ROUTES, {
      initialUrl: '/pin?purpose=departure&direction=to_campus',
    });
    await Promise.resolve(rendered);
    expect(
      await screen.findByText("Something here isn't valid. Check it and try again."),
    ).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/pin');
  });

  // M43 (B25): (app)/notifications, the inbox under its bar.
  it('reach M43 Notifications at /notifications', async () => {
    const rendered = renderRouter(ROUTES, { initialUrl: '/notifications' });
    await Promise.resolve(rendered);
    expect(await screen.findByTestId('inbox.route')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Notifications' })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/notifications');
  });

  // 07 §5.11's lines (Chats: 05 M14, S0-119), with their actions now that the screens they open exist (My trips:
  // Find a ride and Offer a ride, B28 with B30's M22; Chats: Find a ride); each tab's title is its native header's (a
  // host component, read by its props); the page is the board's colour.
  it.each([
    [
      '/trips',
      'trips',
      'Trips',
      'No trips in the next 7 days.',
      sys.background,
      ['Find a ride', 'Offer a ride'],
    ],
    [
      '/chats',
      'chats',
      'Chats',
      'No chats yet. A chat opens when a ride is booked.',
      sys.surface,
      ['Find a ride'],
    ],
  ])(
    'show %s with its title, its empty line and its page colour',
    async (path, id, title, line, page, actions) => {
      const rendered = renderRouter(ROUTES, { initialUrl: path });
      await Promise.resolve(rendered);
      // The tile's glyph is text too, so the line is found inside the state.
      expect(within(await screen.findByTestId(`${id}.empty`)).getByText(line)).toBeOnTheScreen();
      for (const name of ['Find a ride', 'Offer a ride']) {
        if (actions.includes(name)) expect(screen.getByRole('button', { name })).toBeOnTheScreen();
        else expect(screen.queryByRole('button', { name })).toBeNull();
      }
      expect(screen.getByTestId(id)).toHaveStyle({ backgroundColor: page });
      expect(nativeHeader(title)).toBeDefined();
      expect(screen.getByRole('tab', { name: title, selected: true })).toBeOnTheScreen();
      expect(rendered.getPathname()).toBe(path);
    },
  );

  // M13 itself (B33), not a shell: its empty state (05 M13; the S2-Welcome board's drawing, S0-59) with
  // Find a ride, which opens M22 (B30).
  it('show /requests as M13 with its title, its empty line, Find a ride and its page colour', async () => {
    const rendered = renderRouter(ROUTES, { initialUrl: '/requests' });
    await Promise.resolve(rendered);
    expect(
      within(await screen.findByTestId('requests.empty')).getByText(
        'No requests. Requests you send and invites you receive appear here.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Find a ride' })).toBeOnTheScreen();
    expect(screen.queryByText('To answer')).toBeNull();
    expect(screen.getByTestId('requests')).toHaveStyle({ backgroundColor: sys.background });
    expect(nativeHeader('Requests')).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Requests', selected: true })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/requests');
  });

  it.each(['/requests', '/chats'])('open M22 from Find a ride on the empty %s', async (path) => {
    const rendered = renderRouter(ROUTES, { initialUrl: path });
    await Promise.resolve(rendered);
    await fireEvent.press(await screen.findByRole('button', { name: 'Find a ride' }));
    expect(await screen.findByTestId('find-stub')).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/find');
  });

  // M29 (B33 Z3): the route file re-exports the screen; a request this member cannot see is the closed state.
  it('show /request/<id> as M29, closed for a request this member has no part in', async () => {
    const rendered = renderRouter(ROUTES, {
      initialUrl: '/request/11111111-2222-4333-8444-555555555555',
    });
    await Promise.resolve(rendered);
    expect(await screen.findByTestId('request.closed')).toBeOnTheScreen();
    expect(screen.getByText('This request is no longer open.')).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/request/11111111-2222-4333-8444-555555555555');
  });

  it('open the Profile shell, white, with its title and no empty line', async () => {
    await Promise.resolve(renderRouter(ROUTES, { initialUrl: '/profile' }));
    expect(await screen.findByTestId('profile')).toHaveStyle({ backgroundColor: sys.surface });
    expect(screen.queryByTestId('profile.empty')).toBeNull();
    expect(nativeHeader('Profile')).toBeDefined();
  });
});

describe('the not-found route (05 §3.2, M68; B24)', () => {
  it('shows M68 for a path no route file has, and "Go to Home" goes to the index', async () => {
    function Home() {
      return null;
    }
    const rendered = renderRouter(
      { _layout: RootLayout, index: Home, '+not-found': NotFound },
      { initialUrl: '/no-such-page' },
    );
    await Promise.resolve(rendered);
    const home = await screen.findByRole('button', { name: 'Go to Home' });
    expect(rendered.getPathname()).toBe('/no-such-page');
    await fireEvent.press(home);
    await waitFor(() => expect(rendered.getPathname()).toBe('/'));
  });
});

describe('the root layout (07 §11.1; B05b)', () => {
  it('gives every screen cousjTheme and the navigation theme made from it', async () => {
    const seen: { paper?: AppTheme; navigation?: Theme } = {};
    function Probe() {
      seen.paper = useAppTheme();
      seen.navigation = useTheme();
      return null;
    }
    await Promise.resolve(renderRouter({ _layout: RootLayout, index: Probe }, { initialUrl: '/' }));
    await waitFor(() => expect(seen.paper).toBeDefined());
    expect(seen.paper?.colors).toEqual(cousjTheme.colors);
    expect(seen.navigation?.colors.background).toBe(cousjTheme.colors.background);
  });
});

describe("the way back from the test server's logout page (B08b, review round 2)", () => {
  it('/auth/signed-out lands on the sign-in page (M02), never the not-found page', async () => {
    // The app is signed out on arrival (the boot gate keeps a signed-out member on /welcome only).
    mockSession = none;
    function Welcome() {
      return <View testID="m02" />;
    }
    const rendered = renderRouter(
      { _layout: RootLayout, 'auth/signed-out': SignedOut, '(auth)/welcome': Welcome },
      { initialUrl: '/auth/signed-out' },
    );
    await Promise.resolve(rendered);
    expect(await screen.findByTestId('m02')).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe('/welcome');
  });
});

describe('the root layout at boot (M01; getEnv at boot, B08b)', () => {
  it("shows M01's problem state, not the routes, when the build's values are bad, and never a value", async () => {
    mockBuildEnv = { ok: false };
    await Promise.resolve(renderRouter(ROUTES, { initialUrl: '/' }));
    expect(await screen.findByText("We can't reach CoUSJ right now.")).toBeOnTheScreen();
    expect(screen.queryByTestId('home-page')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/EXPO_PUBLIC|sb_publishable|https?:/);
  });
});
