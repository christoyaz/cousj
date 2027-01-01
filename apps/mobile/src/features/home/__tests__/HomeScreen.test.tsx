// M11 Home (05 M11, S0-84 to S0-87; B30): the Where to? card opens M22 ('/find') and Offer a ride the publish flow
// ('/publish', which sends a member who has not attested to M08 itself). On top of the field, from get_home: the
// attention line when something waits, then the next ride. The reads are faked; the map is a stub (CampusesMap has its own test).
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { CampusPoint, Home } from '@cousj/api-client';
import { AccessibilityInfo, Platform } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n } from '../../../test/render';
import type { HomeFocusQuery } from '../home-focus';
import type { HomeQuery } from '../home-queries';
import { HomeScreen } from '../screens/HomeScreen';

afterEach(() => resetConnection());

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockFocused = true;
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({
    push: mockPush,
    back: jest.fn(),
    replace: mockReplace,
    canGoBack: () => true,
  }),
  // Home is in front, unless a test says another screen covers it.
  useIsFocused: () => mockFocused,
  useFocusEffect: (effect: () => void) => {
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]);
  },
}));
let mockQuery: HomeQuery = { status: 'loading' };
let mockBell = 0;
// The rides still to rate (X4): none while features.ratings is off.
let mockRides: { bookingId: string }[] = [];
const mockPendingAsked: unknown[][] = [];
jest.mock('../../ratings/usePendingRatings', () => ({
  usePendingRatings: (...args: unknown[]) => {
    mockPendingAsked.push(args);
    return { query: { status: 'ready', rides: mockRides }, refetch: jest.fn() };
  },
}));
const READ_AT = new Date('2026-12-15T16:00:00Z');
// The own profile, which says whether the first run's About you is still owed (about-you-required.test.ts).
let mockProfile: unknown = { kind: 'loading' };
jest.mock('../../profile', () => ({
  useMyProfile: () => ({ state: mockProfile, retry: jest.fn() }),
  useFaculties: () => ({
    query: { status: 'ready', faculties: [{ code: 'FTEST', name: 'Faculty of Testing' }] },
    retry: jest.fn(),
  }),
}));
// The boot gate (about-you-required.test.ts, AboutYouRoute.test.tsx): the member is in the app.
jest.mock('../../boot', () => ({
  useBoot: () => ({ state: { kind: 'active', offline: false }, retry: jest.fn() }),
}));
jest.mock('../home-queries', () => ({ useHome: () => mockQuery, useHomeBell: () => mockBell }));
// The live pickup time of the next ride has its own test (useNextPickupAt.test.tsx).
let mockLiveAt: Date | undefined;
let mockLiveAskedFor: unknown;
jest.mock('../useNextPickupAt', () => ({
  useNextPickupAt: (next: unknown) => {
    mockLiveAskedFor = next;
    return mockLiveAt;
  },
}));
afterEach(() => {
  mockLiveAt = undefined;
});
// The campuses' points and the map that draws them (CampusesMap has its own test): a stub that gives a campus's id
// when one is tapped.
let mockPoints:
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; points: CampusPoint[] } = {
  status: 'loading',
};
jest.mock('../../campuses', () => ({ useCampusPoints: () => mockPoints }));
// The camera's reads are faked too (home-focus.test.ts has its own): Home waits for them, then gives the map the focus.
let mockFocus: HomeFocusQuery = { status: 'ready', focus: null, position: false };
jest.mock('../home-focus', () => ({ useHomeFocus: () => mockFocus }));
jest.mock('../../offline-card', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { OfflineCardEntry: () => <Text testID="home.offlineCard" /> };
});
let mockCompass: unknown;
let mockMapProps: { focus?: unknown; showPosition?: boolean } = {};
let mockAttributionBottom: number | undefined;
let mockOnLoadState: ((state: 'loaded' | 'failed') => void) | undefined;
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    CampusesMap: ({
      campuses,
      onSelect,
      onLoadState,
      focus,
      showPosition,
      attributionBottom,
      compassPosition,
    }: {
      campuses: CampusPoint[];
      onSelect: (id: string) => void;
      onLoadState: (state: 'loaded' | 'failed') => void;
      focus: unknown;
      showPosition: boolean;
      attributionBottom?: number;
      compassPosition?: unknown;
    }) => {
      mockCompass = compassPosition;
      mockOnLoadState = onLoadState;
      mockMapProps = { focus, showPosition };
      mockAttributionBottom = attributionBottom;
      return (
        <View
          testID="home.map"
          accessibilityLabel={campuses.map((c) => c.code).join()}
          onTouchEnd={() => onSelect(campuses[1]?.id ?? '')}
        />
      );
    },
  };
});

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const NOW = new Date('2026-12-15T16:00:00Z');
const campus = {
  id: '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e',
  code: 'CST',
  shortName: 'CST Mar Roukoz',
};
const CST_POINT = {
  id: campus.id,
  code: 'CST',
  shortName: 'CST Mar Roukoz',
  at: { lat: 33.8653, lng: 35.5632 },
};
const CSH_POINT = {
  id: '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a',
  code: 'CSH',
  shortName: 'CSH Sciences humaines',
  at: { lat: 33.8886, lng: 35.4955 },
};
const none = { requestsToAnswer: 0, invites: 0, tripChanges: 0 };

const riding: Home = {
  firstName: 'Rana',
  next: {
    side: 'riding',
    tripId: TRIP,
    bookingId: '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c',
    departsAt: '2026-12-16T05:20:00+00:00',
    latestArrivalAt: '2026-12-16T05:55:00+00:00',
    direction: 'to_campus',
    campus,
    status: 'confirmed',
    tripStatus: 'scheduled',
    passengers: null,
    seatsLeft: null,
    changed: false,
    driver: {
      id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
      firstName: 'Maya',
      lastName: 'Khoury',
      verified: true,
    },
    pickupEtaAt: '2026-12-16T05:41:00+00:00',
    promisedPickupAt: null,
    driverStartedAt: null,
  },
  attention: none,
};

const driving: Home = {
  firstName: 'Karim',
  next: {
    side: 'driving',
    tripId: TRIP,
    bookingId: null,
    departsAt: '2026-12-16T14:30:00+00:00',
    latestArrivalAt: null,
    direction: 'from_campus',
    campus,
    status: 'scheduled',
    tripStatus: 'scheduled',
    passengers: 2,
    seatsLeft: 1,
    changed: false,
    driver: null,
    pickupEtaAt: null,
    promisedPickupAt: null,
    driverStartedAt: null,
  },
  attention: none,
};

const CARD_HEIGHT = 240;
/** The card's layout event, as the device sends it once the card is drawn. */
const measureCard = () =>
  fireEvent(screen.getByTestId('home.cardFrame', { includeHiddenElements: true }), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 360, height: CARD_HEIGHT } },
  });
const renderUnmeasured = () => renderWithI18n(<HomeScreen now={NOW} />);
/** Draws Home and gives its card its measured height, as the first layout pass does. */
const render = async () => {
  await renderUnmeasured();
  await measureCard();
};

describe('HomeScreen (M11)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockRides = [];
    mockQuery = { status: 'loading' };
    mockBell = 0;
    mockPoints = { status: 'loading' };
    mockFocus = { status: 'ready', focus: null, position: false };
    mockMapProps = {};
    mockAttributionBottom = undefined;
    mockOnLoadState = undefined;
  });

  it('sends a member who never gave a faculty and a campus back to About you (S0-124b)', async () => {
    mockReplace.mockReset();
    mockProfile = { kind: 'ready', profile: { faculty: null, homeCampusId: null } };
    try {
      await renderWithI18n(<HomeScreen />);
      expect(mockReplace).toHaveBeenCalledWith('/about-you');
    } finally {
      mockProfile = { kind: 'loading' };
    }
  });

  it('has the offline strip on its card while offline (S0-88)', async () => {
    setConnection({ offline: true });
    await render();
    expect(screen.getByText("You're offline.")).toBeOnTheScreen();
    // The saved ride's row is on the card too (B96).
    expect(screen.getByTestId('home.offlineCard')).toBeOnTheScreen();
  });

  it('draws the bell named Notifications, opens the inbox, and shows no badge at 0', async () => {
    await render();
    expect(screen.queryByTestId('home.bell.badge')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Notifications' }));
    expect(mockPush.mock.calls).toEqual([['/notifications']]);
  });

  it('the bell reads its unread count: "Notifications, 3 unread" and the red badge', async () => {
    mockBell = 3;
    await render();
    expect(screen.getByRole('button', { name: 'Notifications, 3 unread' })).toBeOnTheScreen();
    expect(
      screen.getByTestId('home.bell.badge', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
  });

  it('draws the campuses on the map behind the card once their points are read, and not before', async () => {
    await render();
    expect(screen.queryByTestId('home.map', { includeHiddenElements: true })).toBeNull();
    await screen.unmount();
    mockPoints = { status: 'error' };
    await render();
    expect(screen.queryByTestId('home.map', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByRole('button', { name: 'Where to?' })).toBeOnTheScreen();
    await screen.unmount();
    // No active campus: no map with nothing on it
    mockPoints = { status: 'ready', points: [] };
    await render();
    expect(screen.queryByTestId('home.map', { includeHiddenElements: true })).toBeNull();
    await screen.unmount();
    mockPoints = { status: 'ready', points: [CST_POINT, CSH_POINT] };
    await render();
    expect(
      screen.getByTestId('home.map', { includeHiddenElements: true }).props.accessibilityLabel,
    ).toBe('CST,CSH');
  });

  it('draws the map only once the card is measured, so the credit never starts low', async () => {
    mockPoints = { status: 'ready', points: [CST_POINT, CSH_POINT] };
    await renderUnmeasured();
    expect(screen.queryByTestId('home.map', { includeHiddenElements: true })).toBeNull();
    await measureCard();
    expect(screen.getByTestId('home.map', { includeHiddenElements: true })).toBeOnTheScreen();
    // 8 dp above the card
    expect(mockAttributionBottom).toBe(CARD_HEIGHT + 8);
  });

  it('draws no zoom buttons over the map, where the bell would cover them (issue 1418 H1)', async () => {
    mockPoints = { status: 'ready', points: [CST_POINT, CSH_POINT] };
    await render();
    expect(screen.getByTestId('home.map', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Zoom out' })).toBeNull();
  });

  it('puts the compass under the bell: 8 dp, the 48 dp bell and 8 dp from the top', async () => {
    mockPoints = { status: 'ready', points: [CST_POINT, CSH_POINT] };
    await render();
    // no insets in the test window
    // eslint-disable-next-line no-restricted-syntax -- MapLibre's ornament position is physical
    expect(mockCompass).toEqual({ top: 64, right: 16 });
  });

  /* eslint-disable no-restricted-syntax -- physical insets and ornament positions */
  it('adds no status-bar inset to the compass: the Android map adds it itself when it reaches the top', async () => {
    mockPoints = { status: 'ready', points: [CST_POINT, CSH_POINT] };
    await renderWithI18n(
      <SafeAreaInsetsContext.Provider value={{ top: 24, bottom: 0, left: 0, right: 0 }}>
        <HomeScreen now={NOW} />
      </SafeAreaInsetsContext.Provider>,
    );
    await measureCard();
    expect(mockCompass).toEqual({ top: 64, right: 16 });
  });
  /* eslint-enable no-restricted-syntax */

  // Run 53022163681 (360x640, font 2.0): the next-ride card grew up over the bell, which then took no tap.
  it('keeps a tall card below the bell, its upper part scrolling', async () => {
    mockQuery = { status: 'ready', home: riding, readAt: NOW };
    await renderWithI18n(
      // eslint-disable-next-line no-restricted-syntax -- physical insets
      <SafeAreaInsetsContext.Provider value={{ top: 24, bottom: 0, left: 0, right: 0 }}>
        <HomeScreen now={NOW} />
      </SafeAreaInsetsContext.Provider>,
    );
    await fireEvent(screen.getByTestId('home-page'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 576 } },
    });
    // Less the status bar, the bell with 8 dp on each side, and the credit line above the card.
    expect(screen.getByTestId('home.card')).toHaveStyle({ maxHeight: 576 - 24 - 64 - 32 });
    expect(screen.getByTestId('home.card.scroll')).toContainElement(
      screen.getByRole('button', { name: 'Where to?' }),
    );
  });

  it('says "Map unavailable" where the points cannot be read or there is no campus, with the card working', async () => {
    await render();
    expect(screen.queryByText('Map unavailable')).toBeNull(); // still reading the points
    await screen.unmount();
    mockPoints = { status: 'error' };
    await render();
    expect(screen.getByText('Map unavailable')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Where to?' })).toBeOnTheScreen();
    await screen.unmount();
    mockPoints = { status: 'ready', points: [] };
    await render();
    expect(screen.getByText('Map unavailable')).toBeOnTheScreen();
  });

  it('says "Map unavailable" over a map whose style failed, and clears when it loads', async () => {
    mockPoints = { status: 'ready', points: [CST_POINT, CSH_POINT] };
    await render();
    expect(screen.queryByText('Map unavailable')).toBeNull();
    await act(() => mockOnLoadState?.('failed'));
    expect(screen.getByText('Map unavailable')).toBeOnTheScreen();
    await act(() => mockOnLoadState?.('loaded'));
    expect(screen.queryByText('Map unavailable')).toBeNull();
  });

  it('opens the map only once the camera reads have answered, and hands it the focus and the dot', async () => {
    mockPoints = { status: 'ready', points: [CST_POINT, CSH_POINT] };
    mockFocus = { status: 'loading' };
    await render();
    expect(screen.queryByTestId('home.map', { includeHiddenElements: true })).toBeNull();
    await screen.unmount();
    const focus = { area: { lat: 33.84, lng: 35.88 }, campus: CST_POINT.at };
    mockFocus = { status: 'ready', focus, position: true };
    await render();
    expect(mockMapProps).toEqual({ focus, showPosition: true });
  });

  it('a tap on a campus pin opens M22 with that campus chosen', async () => {
    mockPoints = { status: 'ready', points: [CST_POINT, CSH_POINT] };
    await render();
    await fireEvent(screen.getByTestId('home.map', { includeHiddenElements: true }), 'touchEnd');
    expect(mockPush.mock.calls).toEqual([
      [{ pathname: '/find', params: { campus: CSH_POINT.id } }],
    ]);
  });

  it('opens Where to? (M22)', async () => {
    await render();
    await fireEvent.press(screen.getByRole('button', { name: 'Where to?' }));
    expect(mockPush.mock.calls).toEqual([['/find']]);
  });

  it('opens the publish flow from Offer a ride', async () => {
    await render();
    await fireEvent.press(screen.getByRole('button', { name: 'Offer a ride' }));
    expect(mockPush.mock.calls).toEqual([['/publish']]);
  });

  it('draws the card at rest while the read runs or when it fails', async () => {
    await render();
    expect(screen.queryByTestId('home.nextRide')).toBeNull();
    expect(screen.queryByTestId('home.attention')).toBeNull();
    await screen.unmount();
    mockQuery = { status: 'error' };
    await render();
    expect(screen.getByRole('button', { name: 'Where to?' })).toBeOnTheScreen();
    expect(screen.queryByTestId('home.nextRide')).toBeNull();
  });

  it('a booked seat: the title line, the card with no seats chip; it opens the trip, its driver row the card', async () => {
    mockQuery = { status: 'ready', readAt: READ_AT, home: riding };
    await render();
    expect(screen.getByRole('header', { name: 'Tomorrow · To CST Mar Roukoz' })).toBeOnTheScreen();
    expect(screen.queryByTestId('home.nextRide.card-seats')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Maya Khoury, Verified' }));
    await fireEvent.press(screen.getByTestId('home.nextRide.card'));
    expect(mockPush.mock.calls).toEqual([
      [{ pathname: '/trip/[tripId]', params: { tripId: TRIP, show: 'driver' } }],
      [{ pathname: '/trip/[tripId]', params: { tripId: TRIP } }],
    ]);
  });

  it("names the day by the read's clock, so a tab left open overnight says Today", async () => {
    mockQuery = { status: 'ready', readAt: new Date('2026-12-16T03:00:00Z'), home: riding };
    await renderWithI18n(<HomeScreen />);
    expect(screen.getByRole('header', { name: 'Today · To CST Mar Roukoz' })).toBeOnTheScreen();
  });

  it('a seat whose driver the server hides draws no next ride', async () => {
    mockQuery = {
      status: 'ready',
      readAt: READ_AT,
      home: {
        ...riding,
        next: riding.next === null ? null : { ...riding.next, driver: null },
      },
    };
    await render();
    expect(screen.queryByTestId('home.nextRide')).toBeNull();
  });

  it('a trip driven: Leaves, the passengers line, one button that opens the trip', async () => {
    mockQuery = { status: 'ready', readAt: READ_AT, home: driving };
    await render();
    expect(screen.getByText('Leaves')).toBeOnTheScreen();
    expect(screen.queryByText('Arrives by')).toBeNull();
    expect(screen.getByText('2 passengers · 1 seat left')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', {
        name: /^Tomorrow · Driving from CST Mar Roukoz, leaves at .*, 2 passengers, 1 seat left$/,
      }),
    );
    expect(mockPush.mock.calls).toEqual([
      [{ pathname: '/trip/[tripId]', params: { tripId: TRIP } }],
    ]);
  });

  describe('Open trip day (S0-86: from T−60 a 48 dp button to M36)', () => {
    const OPEN_AT = new Date('2026-12-16T04:20:00Z'); // 60 min before the seat's 05:20 departure
    const DRIVING_OPEN_AT = new Date('2026-12-16T13:30:00Z'); // 60 min before the trip's 14:30

    it('a booked seat: no button before T−60, the button from T−60 opens M36 and not M26', async () => {
      mockQuery = { status: 'ready', readAt: new Date('2026-12-16T04:19:59Z'), home: riding };
      await renderWithI18n(<HomeScreen />);
      expect(screen.queryByRole('button', { name: 'Open trip day' })).toBeNull();
      await screen.unmount();
      mockQuery = { status: 'ready', readAt: OPEN_AT, home: riding };
      await renderWithI18n(<HomeScreen />);
      await fireEvent.press(screen.getByRole('button', { name: 'Open trip day' }));
      expect(mockPush.mock.calls).toEqual([
        [{ pathname: '/trip/[tripId]/day', params: { tripId: TRIP } }],
      ]);
    });

    it('offline: no T−60 line and no button, they wait for the connection (05 M11 S0-88)', async () => {
      setConnection({ offline: true });
      mockQuery = { status: 'ready', readAt: OPEN_AT, home: riding };
      await renderWithI18n(<HomeScreen />);
      expect(screen.getByTestId('home.nextRide')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Open trip day' })).toBeNull();
      expect(screen.queryByTestId('home.nextRide.status')).toBeNull();
      await act(() => setConnection({ offline: false }));
      expect(screen.getByRole('button', { name: 'Open trip day' })).toBeOnTheScreen();
      expect(screen.getByTestId('home.nextRide.status')).toBeOnTheScreen();
    });

    it('a trip driven: the button sits beside the card, which still opens M26, not inside its button', async () => {
      mockQuery = { status: 'ready', readAt: DRIVING_OPEN_AT, home: driving };
      await renderWithI18n(<HomeScreen />);
      await fireEvent.press(screen.getByRole('button', { name: 'Open trip day' }));
      await fireEvent.press(
        screen.getByRole('button', { name: /^Today · Driving from CST Mar Roukoz,/ }),
      );
      expect(mockPush.mock.calls).toEqual([
        [{ pathname: '/trip/[tripId]/day', params: { tripId: TRIP } }],
        [{ pathname: '/trip/[tripId]', params: { tripId: TRIP } }],
      ]);
      expect(
        screen.getByRole('button', { name: 'Open trip day' }).props.accessibilityLabel,
      ).not.toMatch(/passengers/);
    });

    it('opens by itself when T−60 passes while Home stays open, with no new read', async () => {
      jest.useFakeTimers({ now: new Date('2026-12-16T04:19:00Z') });
      try {
        mockQuery = { status: 'ready', readAt: new Date('2026-12-16T04:19:00Z'), home: riding };
        await renderWithI18n(<HomeScreen />);
        expect(screen.queryByRole('button', { name: 'Open trip day' })).toBeNull();
        await act(async () => {
          await jest.advanceTimersByTimeAsync(2 * 60_000);
        });
        expect(screen.getByRole('button', { name: 'Open trip day' })).toBeOnTheScreen();
      } finally {
        jest.useRealTimers();
      }
    });

    it('the ride status line: none before T−60, "Ride hasn\'t started yet" from T−60, "On the way · live" once the driver has started', async () => {
      const seat = riding.next;
      if (seat === null || seat.side !== 'riding') throw new Error('fixture');
      mockQuery = { status: 'ready', readAt: new Date('2026-12-16T04:19:59Z'), home: riding };
      await renderWithI18n(<HomeScreen />);
      expect(screen.queryByText("Ride hasn't started yet")).toBeNull();
      expect(screen.queryByText('On the way · live')).toBeNull();
      await screen.unmount();
      mockQuery = { status: 'ready', readAt: OPEN_AT, home: riding };
      await renderWithI18n(<HomeScreen />);
      expect(screen.getByText("Ride hasn't started yet")).toBeOnTheScreen();
      expect(screen.queryByText('On the way · live')).toBeNull();
      await screen.unmount();
      const started: Home = {
        ...riding,
        next: { ...seat, driverStartedAt: '2026-12-16T05:19:30+00:00' },
      };
      mockQuery = { status: 'ready', readAt: new Date('2026-12-16T05:20:00Z'), home: started };
      await renderWithI18n(<HomeScreen />);
      expect(screen.getByText('On the way · live')).toBeOnTheScreen();
      expect(screen.queryByText("Ride hasn't started yet")).toBeNull();
      expect(screen.getByRole('button', { name: 'Open trip day' })).toBeOnTheScreen();
    });

    it('a trip driven draws no status line', async () => {
      mockQuery = { status: 'ready', readAt: DRIVING_OPEN_AT, home: driving };
      await renderWithI18n(<HomeScreen />);
      expect(screen.queryByText("Ride hasn't started yet")).toBeNull();
      expect(screen.queryByText('On the way · live')).toBeNull();
    });

    it('no button on a cancelled seat or a cancelled trip', async () => {
      const seat = riding.next;
      if (seat === null || seat.side !== 'riding') throw new Error('fixture');
      const cancelledSeat: Home = { ...riding, next: { ...seat, status: 'cancelled_by_driver' } };
      mockQuery = { status: 'ready', readAt: OPEN_AT, home: cancelledSeat };
      await renderWithI18n(<HomeScreen />);
      expect(screen.queryByRole('button', { name: 'Open trip day' })).toBeNull();
      await screen.unmount();
      const cancelledTrip: Home = {
        ...driving,
        next: driving.next === null ? null : { ...driving.next, tripStatus: 'cancelled' },
      };
      mockQuery = { status: 'ready', readAt: DRIVING_OPEN_AT, home: cancelledTrip };
      await renderWithI18n(<HomeScreen />);
      expect(screen.queryByRole('button', { name: 'Open trip day' })).toBeNull();
    });
  });

  it('one kind waiting: the line names it and opens its page', async () => {
    mockQuery = {
      status: 'ready',
      readAt: READ_AT,
      home: { ...driving, next: null, attention: { ...none, requestsToAnswer: 2 } },
    };
    await render();
    await fireEvent.press(screen.getByRole('button', { name: /2 requests to answer/ }));
    expect(mockPush.mock.calls).toEqual([['/requests']]);
  });

  it('a ride to rate: the line says so and opens its rating (X4)', async () => {
    mockRides = [{ bookingId: 'b1' }, { bookingId: 'b2' }];
    mockQuery = {
      status: 'ready',
      readAt: READ_AT,
      home: { ...driving, next: null, attention: none },
    };
    await render();
    // Read with Home, and again with each new read of it (the key).
    expect(mockPendingAsked.at(-1)).toEqual([true, String(READ_AT.getTime())]);
    await fireEvent.press(screen.getByRole('button', { name: /2 rides to rate/ }));
    expect(mockPush.mock.calls).toEqual([['/rate/b1']]);
  });

  it('a ride to rate beside another kind: both on the line, the sheet row opens the rating', async () => {
    mockRides = [{ bookingId: 'b1' }];
    mockQuery = {
      status: 'ready',
      readAt: READ_AT,
      home: { ...driving, next: null, attention: { ...none, invites: 1 } },
    };
    await render();
    await fireEvent.press(screen.getByRole('button', { name: /1 invite · 1 ride to rate/ }));
    await fireEvent.press(screen.getByRole('button', { name: '1 ride to rate' }));
    expect(mockPush.mock.calls).toEqual([['/rate/b1']]);
  });

  it('several kinds: one line joined by " · ", then a list sheet whose rows open their pages', async () => {
    mockQuery = {
      status: 'ready',
      readAt: READ_AT,
      home: {
        ...riding,
        next: null,
        attention: { requestsToAnswer: 0, invites: 1, tripChanges: 2 },
      },
    };
    await render();
    await fireEvent.press(screen.getByRole('button', { name: /1 invite · 2 trips changed/ }));
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: '2 trips changed' }));
    expect(mockPush.mock.calls).toEqual([['/trips']]);
  });

  it('nothing waits: no line', async () => {
    mockQuery = { status: 'ready', readAt: READ_AT, home: { ...riding, next: null } };
    await render();
    expect(screen.queryByTestId('home.attention')).toBeNull();
  });
});

describe('Home on iOS: "Map unavailable" is said (05 M11 S0-88)', () => {
  let said: string[];
  beforeEach(() => {
    said = [];
    mockPoints = { status: 'error' };
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((words) => void said.push(words));
  });
  afterEach(() => {
    mockFocused = true;
    mockPoints = { status: 'loading' };
    jest.restoreAllMocks();
  });

  it('when the map cannot be drawn', async () => {
    await renderWithI18n(<HomeScreen />);
    expect(said).toEqual(['Map unavailable']);
    expect(screen.getByTestId('map-unavailable-live').props.accessibilityLiveRegion).toBe('polite');
  });

  it('not while another screen covers Home', async () => {
    mockFocused = false;
    await renderWithI18n(<HomeScreen />);
    expect(said).toEqual([]);
  });
});

describe('a failed refresh of Home (05 §4.1 S-ERR; S0-71)', () => {
  const stale = (retry: () => void): HomeQuery => ({
    status: 'ready',
    readAt: READ_AT,
    home: riding,
    refresh: { retry, retrying: false },
  });

  it('says "Couldn\'t refresh." with Try again above the next ride', async () => {
    const retry = jest.fn();
    mockQuery = stale(retry);
    await render();
    await fireEvent.press(screen.getByRole('button', { name: /Couldn't refresh.*Try again/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('leaves it to the offline strip while offline', async () => {
    mockQuery = stale(jest.fn());
    await act(() => setConnection({ offline: true }));
    await render();
    expect(screen.getByText(/You're offline/)).toBeOnTheScreen();
    expect(screen.queryByText("Couldn't refresh.")).toBeNull();
  });
});

// B38b (05 M11, §4.3 Pickup range): the next ride's card shows the live pickup once there is one.
describe('HomeScreen, the live pickup range', () => {
  it('draws the range around the live time, not the planned one', async () => {
    mockQuery = { status: 'ready', home: riding, readAt: NOW };
    mockLiveAt = new Date('2026-12-16T05:52:00Z');
    await render();
    expect(mockLiveAskedFor).toBe(riding.next);
    // 07:52 in Beirut, give or take 2 min; planned would be 07:39 to 07:43
    expect(screen.getByText('07:50\u2009\u2060\u2013\u2009\u206007:54')).toBeOnTheScreen();
    expect(screen.queryByText('07:39\u2009\u2060\u2013\u2009\u206007:43')).toBeNull();
  });
});
