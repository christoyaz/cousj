// M22 wired (05 M22, S0-90; B30): the `(app)/find` route's screen. The campuses and the Recent rows come from their
// hooks (faked here); a campus given by the route is chosen already; the place row pushes M17 with the purpose,
// the direction and the campus, and the point M17 confirmed (lib/pin-result.ts) is taken when M22 is focused
// again; Search keeps the search in the find session and pushes the results. Nothing calls the server on its own.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import type { Campus } from '@cousj/api-client';
import { putPinResult, takePinResult } from '../../../lib/pin-result';
import { renderWithI18n } from '../../../test/render';
import { currentSearch, forgetFind, rememberDirection, rememberedDirection } from '../session';
import { FindRoute } from '../screens/FindRoute';

const mockPush = jest.fn<undefined, [unknown]>();
const mockBack = jest.fn<undefined, []>();
let mockParams: Record<string, string> = {};
let mockFocus: (() => void) | null = null;
const mockEffects = new Set<() => void>();
/** False once a page covers M22: a focus effect is then registered but not run. */
let mockFocused = true;

// The find session listens for a sign-out on the app's client: a client with only that.
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
    },
  }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: jest.fn(),
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => mockParams,
  // M22 takes the point when it is focused: the tests focus it by hand.
  // As the real one while the page is focused: run on mount and whenever the callback changes.
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual<typeof import('react')>('react');
    useEffect(() => {
      mockEffects.add(effect);
      mockFocus = () => mockEffects.forEach((run) => run());
      if (mockFocused) effect();
      return () => {
        mockEffects.delete(effect);
      };
    }, [effect]);
  },
}));

beforeEach(() => {
  mockFocused = true;
  mockSaved = { status: 'ready', rides: [] };
});

const CAMPUSES: Campus[] = [
  {
    id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
    code: 'CXA',
    short_name: 'CXA North Hill',
    name: 'Health Sciences Campus',
    aliases: [],
    address: 'North Hill, Rue des Pins',
    sort: 1,
  },
];
const CXA = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

let mockCampuses: unknown = { status: 'ready', campuses: CAMPUSES };
jest.mock('../../campuses', () => ({
  useActiveCampuses: () => ({ query: mockCampuses, retry: jest.fn() }),
}));
// The newest recent pin (get_my_recent_pins), as the hook gives it: null while loading, on failure and with none.
let mockPickup: { label: string; lat: number; lng: number } | null = null;
// The home point as the pin feature offers it (home-point.test.ts): none unless a test gives one.
let mockHome: unknown = { status: 'none' };
jest.mock('../../pin', () => ({ useHomePlace: () => mockHome }));
let mockRecent: { campusId: string }[] = [];
let mockSaved: unknown = { status: 'ready', rides: [] };
const mockReread = jest.fn<undefined, []>();
// The timing mark of a search (05 §16): only that it is stamped at the send.
const mockSubmitted = jest.fn<void, []>();
jest.mock('../../../lib/perf', () => ({
  ...jest.requireActual<typeof import('../../../lib/perf')>('../../../lib/perf'),
  perfSubmitted: () => mockSubmitted(),
}));
jest.mock('../useSavedRides', () => ({
  useSavedRides: () => ({
    state: mockSaved,
    deletingIds: [],
    remove: jest.fn(),
    retry: mockReread,
  }),
}));
jest.mock('../search-queries', () => ({
  useRecentCampuses: () => ({
    query: { status: 'ready', campuses: mockRecent },
    retry: jest.fn(),
  }),
  useRecentPickup: () => mockPickup,
}));

const POINT = { label: 'Zouk Mosbeh, main road', lat: 33.96512, lng: 35.61234 };

// Wed 16 Dec 2026, 06:00 in Beirut, before the times the tests pick: a past time is refused (03 §4.4).
const MORNING = new Date('2026-12-16T04:00:00Z');

/** Only the date is faked: the render and its promises keep running. */
function fakeDate(now: Date) {
  jest.useFakeTimers({
    now,
    doNotFake: [
      'nextTick',
      'setImmediate',
      'clearImmediate',
      'setTimeout',
      'clearTimeout',
      'setInterval',
      'clearInterval',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'hrtime',
      'performance',
    ],
  });
}

async function setTime(iso: string) {
  const [field] = screen
    .getAllByRole('button')
    .filter((b) => /^(Arrive at|Leave) CXA North Hill/.test(String(b.props.accessibilityLabel)));
  if (field === undefined) throw new Error('no time field');
  // The iOS wheels stay open after a pick, and a second press would close them.
  if (screen.queryByTestId('find.time-picker') === null) await fireEvent.press(field);
  await fireEvent(screen.getByTestId('find.time-picker'), 'change', {
    nativeEvent: { timestamp: Date.parse(iso), utcOffset: 180 },
  });
}

describe('FindRoute (M22 wired)', () => {
  afterEach(() => jest.useRealTimers());
  beforeEach(() => {
    fakeDate(MORNING);
    mockPush.mockClear();
    mockParams = {};
    mockFocus = null;
    mockPickup = null;
    mockReread.mockClear();
    mockSaved = { status: 'ready', rides: [] };
    mockCampuses = { status: 'ready', campuses: CAMPUSES };
    forgetFind();
    takePinResult('pickup');
    takePinResult('dropoff');
  });

  it('shows the title and the campus step, then the trip step with the campus the route gives', async () => {
    await renderWithI18n(<FindRoute />);
    expect(screen.getByRole('header', { name: 'Where to?' })).toBeOnTheScreen();
    expect(screen.getByText('CXA North Hill')).toBeOnTheScreen();
    await screen.unmount();
    mockParams = { campus: CXA };
    await renderWithI18n(<FindRoute />);
    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled();
  });

  it('opens the pin picker for the pickup with the direction and the campus', async () => {
    mockParams = { campus: CXA };
    await renderWithI18n(<FindRoute />);
    const [place] = screen
      .getAllByRole('button')
      .filter((b) => /pickup point|drop-off point/.test(String(b.props.accessibilityLabel)));
    if (place === undefined) throw new Error('no place row');
    await fireEvent.press(place);
    const pushed = mockPush.mock.calls[0]?.[0] as { pathname: string; params: object };
    expect(pushed.pathname).toBe('/pin');
    expect(pushed.params).toEqual({
      purpose: expect.stringMatching(/^(pickup|dropoff)$/) as unknown,
      direction: expect.stringMatching(/^(to_campus|from_campus)$/) as unknown,
      campus: CXA,
    });
    // The pin's own coordinates never travel in the route.
    expect(JSON.stringify(pushed)).not.toMatch(/lat|lng/);
  });

  it('takes the confirmed point once on focus, then searches with it and opens the results', async () => {
    mockParams = { campus: CXA };
    await renderWithI18n(<FindRoute />);
    // The direction of the hour decides the purpose: put the point for both, as M17 would for one.
    putPinResult('pickup', POINT);
    putPinResult('dropoff', POINT);
    await act(() => mockFocus?.());
    expect(await screen.findByText(POINT.label)).toBeOnTheScreen();
    await setTime('2026-12-16T05:55:00Z');
    await fireEvent.press(screen.getByRole('button', { name: 'Search' }));
    expect(mockPush.mock.calls.at(-1)).toEqual(['/find/results']);
    const search = currentSearch();
    expect(search?.query.campusId).toBe(CXA);
    expect(search?.query.pin).toEqual({ lat: POINT.lat, lng: POINT.lng });
    expect(search?.query.localTime).toBe('07:55');
    expect(search?.campus).toEqual({ shortName: 'CXA North Hill', code: 'CXA' });
    expect(search?.place.label).toBe(POINT.label);
  });

  // 05 M22 (S0-90): the search carries the "Every week" switch; search_trips has no such parameter.
  it('keeps the Every week choice with the search, and sends the server nothing for it', async () => {
    mockParams = { campus: CXA };
    await renderWithI18n(<FindRoute />);
    putPinResult('pickup', POINT);
    putPinResult('dropoff', POINT);
    await act(() => mockFocus?.());
    await screen.findByText(POINT.label);
    await setTime('2026-12-16T05:55:00Z');
    await fireEvent.press(screen.getByRole('switch', { name: 'Every week' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Search' }));
    expect(currentSearch()?.weekly).toBe(true);
    expect(currentSearch()?.query).not.toHaveProperty('weekly');
  });

  // Review (Tue 15 Dec 2026): a double tap on Search is one search (search_trips is rate-limited, 08 §14.2).
  it('opens the results once for a double tap on Search, and again after coming back', async () => {
    mockParams = { campus: CXA };
    await renderWithI18n(<FindRoute />);
    putPinResult('pickup', POINT);
    putPinResult('dropoff', POINT);
    await act(() => mockFocus?.());
    await setTime('2026-12-16T05:55:00Z');
    const search = screen.getByRole('button', { name: 'Search' });
    mockSubmitted.mockClear();
    await fireEvent.press(search);
    await fireEvent.press(search);
    expect(mockPush.mock.calls).toEqual([['/find/results']]);
    expect(mockSubmitted).toHaveBeenCalledTimes(1);
    await act(() => mockFocus?.());
    await fireEvent.press(search);
    expect(mockPush.mock.calls).toEqual([['/find/results'], ['/find/results']]);
  });

  it('shows the error with Try again when the campuses cannot be read', async () => {
    mockCampuses = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    await renderWithI18n(<FindRoute />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  });

  it('the campuses error has Get help, which opens M67 (B26)', async () => {
    mockCampuses = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
    await renderWithI18n(<FindRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockPush).toHaveBeenLastCalledWith('/help');
  });

  it('goes back from the top bar', async () => {
    await renderWithI18n(<FindRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

// 05 M22: the direction is "by Beirut time: before 12:00 → To; remembered for the session", and the route may
// carry `direction`. The clock is Wed 16 Dec 2026, 14:00 in Beirut (UTC+2): the hour says "From the campus".
describe('FindRoute: the direction of the session (demo gap 9, DS-03 and DS-06)', () => {
  const AFTERNOON = new Date('2026-12-16T12:00:00Z');
  const arriveBy = () => screen.queryByRole('button', { name: 'Arrive at CXA North Hill by' });
  const leaveAt = () => screen.queryByRole('button', { name: 'Leave CXA North Hill at' });

  beforeEach(() => {
    mockParams = { campus: CXA };
    mockPickup = null;
    forgetFind();
    // Only the date is faked: the render and its promises keep running.
    jest.useFakeTimers({
      now: AFTERNOON,
      doNotFake: [
        'nextTick',
        'setImmediate',
        'clearImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'hrtime',
        'performance',
      ],
    });
  });
  afterEach(() => jest.useRealTimers());

  it('opens on the direction of the hour when nothing was chosen: from the campus after noon', async () => {
    await renderWithI18n(<FindRoute />);
    expect(leaveAt()).toBeOnTheScreen();
    expect(arriveBy()).toBeNull();
    // Opening the page is not a choice: nothing is remembered.
    expect(rememberedDirection()).toBeNull();
  });

  it('keeps the direction the member chose when the page opens again in the same session', async () => {
    await renderWithI18n(<FindRoute />);
    await fireEvent.press(screen.getByRole('button', { name: /^Swap the direction/ }));
    expect(arriveBy()).toBeOnTheScreen();
    expect(rememberedDirection()).toBe('to_campus');
    await screen.unmount();
    await renderWithI18n(<FindRoute />);
    expect(arriveBy()).toBeOnTheScreen();
    expect(leaveAt()).toBeNull();
  });

  it('opens on the remembered direction, and a sign-out brings back the hour', async () => {
    rememberDirection('to_campus');
    await renderWithI18n(<FindRoute />);
    expect(arriveBy()).toBeOnTheScreen();
    await screen.unmount();
    forgetFind();
    await renderWithI18n(<FindRoute />);
    expect(leaveAt()).toBeOnTheScreen();
  });

  it('lets the route link win over the remembered direction, and remembers what is chosen after it', async () => {
    rememberDirection('to_campus');
    mockParams = { campus: CXA, direction: 'from_campus' };
    await renderWithI18n(<FindRoute />);
    expect(leaveAt()).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^Swap the direction/ }));
    expect(rememberedDirection()).toBe('to_campus');
  });

  it('ignores a direction in the link that is neither to_campus nor from_campus', async () => {
    mockParams = { campus: CXA, direction: 'sideways' };
    await renderWithI18n(<FindRoute />);
    expect(leaveAt()).toBeOnTheScreen();
  });
});

// 05 M22 Accept: "the last used values prefill (from get_my_recent_pins() ...)". The home point comes first (02
// S0-124b); with none, the newest recent point is the pickup: DS-03 and DS-06 start from Maya's "Kaslik exit".
describe('FindRoute: the pre-filled pickup (demo gap 9)', () => {
  const KASLIK = { label: 'Kaslik exit', lat: 33.9795, lng: 35.6191 };
  afterEach(() => jest.useRealTimers());
  beforeEach(() => {
    fakeDate(MORNING);
    mockParams = {};
    mockPickup = null;
    mockHome = { status: 'none' };
    forgetFind();
    takePinResult('pickup');
    takePinResult('dropoff');
  });

  it('shows the newest recent point as the point row, and Search runs with it once the time is set', async () => {
    mockParams = { campus: CXA };
    mockPickup = KASLIK;
    await renderWithI18n(<FindRoute />);
    expect(await screen.findByText('Kaslik exit')).toBeOnTheScreen();
    await setTime('2026-12-16T05:55:00Z');
    await fireEvent.press(screen.getByRole('button', { name: 'Search' }));
    expect(currentSearch()?.query.pin).toEqual({ lat: KASLIK.lat, lng: KASLIK.lng });
    expect(currentSearch()?.place.label).toBe('Kaslik exit');
  });

  it('pre-fills before a campus is chosen, so the campus step first and one tap on a campus is enough', async () => {
    mockPickup = KASLIK;
    await renderWithI18n(<FindRoute />);
    await fireEvent.press(
      screen.getByRole('radio', { name: 'CXA North Hill, North Hill, Rue des Pins' }),
    );
    expect(await screen.findByText('Kaslik exit')).toBeOnTheScreen();
  });

  it('opens at the home point, before the last used one', async () => {
    mockParams = { campus: CXA };
    mockPickup = KASLIK;
    mockHome = { status: 'ready', place: { label: 'Zouk Mosbeh', lat: 33.95, lng: 35.62 } };
    await renderWithI18n(<FindRoute />);
    expect(await screen.findByText('Zouk Mosbeh')).toBeOnTheScreen();
    expect(screen.queryByText('Kaslik exit')).toBeNull();
  });

  it('waits for the home point before falling back to the last used one', async () => {
    mockParams = { campus: CXA };
    mockPickup = KASLIK;
    mockHome = { status: 'loading' };
    await renderWithI18n(<FindRoute />);
    expect(screen.queryByText('Kaslik exit')).toBeNull();
  });

  it('shows no point when there is no recent one', async () => {
    mockParams = { campus: CXA };
    await renderWithI18n(<FindRoute />);
    expect(screen.queryByText('Kaslik exit')).toBeNull();
    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled();
  });

  it('gives way to a point the member confirms on M17', async () => {
    mockParams = { campus: CXA };
    mockPickup = KASLIK;
    await renderWithI18n(<FindRoute />);
    expect(await screen.findByText('Kaslik exit')).toBeOnTheScreen();
    putPinResult('pickup', POINT);
    putPinResult('dropoff', POINT);
    await act(() => mockFocus?.());
    expect(await screen.findByText(POINT.label)).toBeOnTheScreen();
    expect(screen.queryByText('Kaslik exit')).toBeNull();
  });

  const RIDE = {
    id: 'a9100000-0000-4000-8000-000000000001',
    direction: 'to_campus',
    campusId: CXA,
    pointLabel: 'Gemmayzeh',
    weekdays: 1,
    windowStart: '07:25',
    windowEnd: '07:55',
  };
  const ROW = 'To CXA North Hill, by 07:55, From Gemmayzeh · Mondays';

  beforeEach(() => {
    mockPush.mockClear();
    mockReread.mockClear();
    mockSaved = { status: 'ready', rides: [] };
    mockRecent = [];
  });

  it('lists the saved rides on the campus step; a row opens its results once, Manage opens M69', async () => {
    mockSaved = { status: 'ready', rides: [RIDE, { ...RIDE, id: 'closed', campusId: 'gone' }] };
    await renderWithI18n(<FindRoute />);
    expect(screen.getByRole('header', { name: 'Saved rides' })).toBeOnTheScreen();
    expect(screen.getAllByTestId(/^find\.saved\.row\.[^-]+(-[^-]+){4}$/)).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: ROW }));
    await fireEvent.press(screen.getByRole('button', { name: ROW }));
    expect(mockPush.mock.calls).toEqual([
      [{ pathname: '/find/results', params: { saved: RIDE.id } }],
    ]);
    await act(() => mockFocus?.());
    await fireEvent.press(screen.getByRole('button', { name: 'Manage saved rides' }));
    expect(mockPush.mock.calls.at(-1)).toEqual(['/saved-searches']);
  });

  it('has no saved section while loading, when the read fails (the flag off) or with none', async () => {
    for (const state of [
      { status: 'loading' },
      { status: 'error', retrying: false },
      { status: 'ready', rides: [] },
    ]) {
      mockSaved = state;
      await renderWithI18n(<FindRoute />);
      expect(screen.queryByText('Saved rides')).toBeNull();
      await screen.unmount();
    }
  });

  it('reads the saved rides again when M22 is focused again, not the first time', async () => {
    await renderWithI18n(<FindRoute />);
    expect(mockReread).not.toHaveBeenCalled();
    await act(() => mockFocus?.());
    expect(mockReread).toHaveBeenCalledTimes(1);
  });

  it('does not read them again when only the direction is swapped', async () => {
    mockParams = { campus: CXA };
    await renderWithI18n(<FindRoute />);
    await fireEvent.press(screen.getByRole('button', { name: /swap/i }));
    expect(mockReread).not.toHaveBeenCalled();
  });

  it('keeps Manage when every saved ride is to a closed campus, so it can be deleted', async () => {
    mockSaved = { status: 'ready', rides: [{ ...RIDE, campusId: 'gone' }] };
    await renderWithI18n(<FindRoute />);
    expect(screen.queryAllByTestId(/^find\.saved\.row\./)).toHaveLength(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Manage saved rides' }));
    expect(mockPush.mock.calls).toEqual([['/saved-searches']]);
  });

  it('draws no empty radio group when there is no recent campus', async () => {
    await renderWithI18n(<FindRoute />);
    expect(JSON.stringify(screen.toJSON()).match(/"radiogroup"/g)).toHaveLength(1);
  });

  it('draws them under Recent and outside the campus radio groups', async () => {
    mockSaved = { status: 'ready', rides: [RIDE] };
    mockRecent = [{ campusId: CXA }];
    await renderWithI18n(<FindRoute />);
    const tree = JSON.stringify(screen.toJSON());
    const at = (id: string) => tree.indexOf(`"testID":"${id}"`);
    expect(at('find.campus.recent.CXA')).toBeGreaterThan(-1);
    expect(at('find.saved')).toBeGreaterThan(at('find.campus.recent.CXA'));
    expect(at('find.campus.CXA')).toBeGreaterThan(at('find.saved'));
    let node = screen.getByTestId('find.saved').parent;
    while (node !== null) {
      expect(node.props.accessibilityRole).not.toBe('radiogroup');
      node = node.parent;
    }
  });

  it('says a range from campus as a range', async () => {
    mockSaved = {
      status: 'ready',
      rides: [{ ...RIDE, direction: 'from_campus', windowStart: '17:00', windowEnd: '18:00' }],
    };
    await renderWithI18n(<FindRoute />);
    expect(screen.getByRole('button', { name: /between 17:00 and 18:00/ })).toBeOnTheScreen();
  });

  it('hides the saved rides while a campus is searched', async () => {
    mockSaved = { status: 'ready', rides: [RIDE] };
    await renderWithI18n(<FindRoute />);
    await fireEvent.changeText(screen.getByRole('search', { name: 'Search a campus' }), 'north');
    expect(screen.queryByText('Saved rides')).toBeNull();
  });
});

// Screen check, Thu 24 Dec 2026. The clock is Wed 16 Dec 2026, 14:00 in Beirut (UTC+2); search_trips takes a time
// from now to now + 7 days (03 §4.4) and refuses any other with horizon_exceeded.
describe('FindRoute: times the server refuses, and Back from the campus list', () => {
  const AFTERNOON = new Date('2026-12-16T12:00:00Z');

  beforeEach(() => {
    mockParams = { campus: CXA, direction: 'to_campus' };
    mockPickup = POINT;
    mockBack.mockClear();
    mockCampuses = { status: 'ready', campuses: CAMPUSES };
    forgetFind();
    jest.useFakeTimers({
      now: AFTERNOON,
      doNotFake: [
        'nextTick',
        'setImmediate',
        'clearImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'hrtime',
        'performance',
      ],
    });
  });
  afterEach(() => jest.useRealTimers());

  const searchButton = () => screen.getByRole('button', { name: 'Search' });

  it('a time already past today keeps Search off and says so', async () => {
    await renderWithI18n(<FindRoute />);
    await setTime('2026-12-16T07:00:00Z'); // 09:00 today
    expect(searchButton()).toBeDisabled();
    expect(screen.getByText('That time has passed. Choose a later one.')).toBeOnTheScreen();
  });

  it('a time past the 7-day limit on the last day keeps Search off and names the latest time', async () => {
    await renderWithI18n(<FindRoute />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Wed 23 Dec' }));
    await setTime('2026-12-23T14:00:00Z'); // 16:00, two hours past the limit
    expect(searchButton()).toBeDisabled();
    expect(screen.getByText('On this day, choose 14:00 or earlier.')).toBeOnTheScreen();
    await setTime('2026-12-23T11:00:00Z'); // 13:00
    expect(searchButton()).toBeEnabled();
  });

  it('Back from the campus list returns to the trip step, keeping the point and the time', async () => {
    await renderWithI18n(<FindRoute />);
    await setTime('2026-12-16T14:00:00Z');
    const [campusRow] = screen
      .getAllByRole('button')
      .filter(
        (b) =>
          /^(To|From|Campus).*CXA|CXA.*campus/i.test(String(b.props.accessibilityLabel)) &&
          !/^(Arrive|Leave)/.test(String(b.props.accessibilityLabel)),
      );
    if (campusRow === undefined) throw new Error('no campus row');
    await fireEvent.press(campusRow);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockBack).not.toHaveBeenCalled();
    expect(screen.getByText(POINT.label)).toBeOnTheScreen();
    expect(searchButton()).toBeEnabled();
  });

  it('Android’s Back from the campus list returns to the trip step too, only while M22 is focused', async () => {
    const add = jest.spyOn(BackHandler, 'addEventListener');
    await renderWithI18n(<FindRoute />);
    await setTime('2026-12-16T14:00:00Z');
    mockEffects.clear();
    mockFocused = false;
    await fireEvent.press(
      screen.getByRole('button', { name: 'To CXA North Hill. Change the campus' }),
    );
    // Nothing listens until the screen's focus effect runs.
    expect(add).not.toHaveBeenCalled();
    await act(() => {
      mockEffects.forEach((effect) => effect());
    });
    const listener = add.mock.calls.at(-1)?.[1] as () => boolean;
    await act(() => {
      expect(listener()).toBe(true);
    });
    expect(searchButton()).toBeEnabled();
    add.mockRestore();
  });

  it('a time that passes while the page is open turns Search off', async () => {
    // The page's own clock must be on the fake timers for this one.
    jest.useFakeTimers({
      now: new Date(),
      doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
    });
    await renderWithI18n(<FindRoute />);
    await setTime('2026-12-16T12:05:00Z'); // 14:05, five minutes ahead
    expect(searchButton()).toBeEnabled();
    await act(() => {
      jest.advanceTimersByTime(10 * 60_000);
    });
    expect(screen.getByText('That time has passed. Choose a later one.')).toBeOnTheScreen();
    expect(searchButton()).toBeDisabled();
  });
});

// The window of search_trips is 05:00–22:59 Beirut (03 DL-6): a form left open into the evening.
describe('FindRoute: the last searchable time of today passes while the page is open', () => {
  const open = async () => {
    mockParams = { campus: CXA, direction: 'to_campus' };
    mockPickup = POINT;
    mockCampuses = { status: 'ready', campuses: CAMPUSES };
    forgetFind();
    jest.useFakeTimers({
      now: new Date('2026-12-16T20:50:00Z'), // 22:50 in Beirut
      doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
    });
    await renderWithI18n(<FindRoute />);
  };
  const later = () =>
    act(() => {
      jest.advanceTimersByTime(20 * 60_000);
    });
  const chosen = (name: string) => screen.queryByRole('radio', { name, checked: true });
  afterEach(() => jest.useRealTimers());

  it('moves a day the member did not choose to tomorrow', async () => {
    await open();
    expect(chosen('Today')).not.toBeNull();
    await later();
    // Past 23:00 the same day: today is still a chip, no longer the chosen one.
    expect(chosen('Tomorrow')).not.toBeNull();
  });

  it('keeps the day the member chose', async () => {
    await open();
    await fireEvent.press(screen.getByRole('radio', { name: 'Tomorrow' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Today' }));
    await later();
    expect(chosen('Today')).not.toBeNull();
  });

  it('keeps the day under a time the member chose', async () => {
    await open();
    await setTime('2026-12-16T20:55:00Z'); // 22:55 today
    await later();
    expect(chosen('Today')).not.toBeNull();
    expect(screen.getByText('That time has passed. Choose a later one.')).toBeOnTheScreen();
  });
});
