// M37 for one trip (05 M37 as amended by S0-114; 04 §4.4; B38): the Navigate route reads the driver's stops left
// (get_navigation_stops). Without a saved app it draws the chooser sheet "Navigate with" (Google Maps: every stop;
// Waze: the next stop; on Android "Other app": the next stop, the `geo:` intent), "We'll remember it. You can
// change it in Settings." and "The stop locations go to the app you choose."; a choice opens that app, saves its
// name on the phone only once the app opened, and goes back to the trip. With a saved app it opens it at once,
// with no sheet. Only coordinates leave the phone, never a stop's label. A hand-over that fails keeps the
// chooser with a sentence and saves nothing. The Supabase client is a fake that answers as postgrest-js does.
// Queried by role and name.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { BackHandler, Linking, Platform } from 'react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { NAV_APP_KEY } from '../nav-preference';
import { NavigateRoute } from '../screens/NavigateRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockBack = jest.fn();
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const LABEL = 'Maya Khoury, Jounieh Kaslik';

/** A pickup and then the campus: the two stops the driver still has to reach. */
const stopsAnswer = {
  trip_id: TRIP,
  direction: 'to_campus',
  stops: [
    { seq: 1, kind: 'pickup', label: LABEL, lat: 33.98, lng: 35.62 },
    { seq: null, kind: 'campus', label: 'CST Mar Roukoz', lat: 33.8655432, lng: 35.5634561 },
  ],
};

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: '{}' },
  status,
});
const reads = (answer: () => Answer) => (call: Call) =>
  Promise.resolve(call.name === 'get_navigation_stops' ? answer() : raised('unexpected', 500));

const google = () => screen.findByRole('button', { name: 'Google Maps, All 2 stops' });
const waze = () => screen.findByRole('button', { name: 'Waze, Next stop only' });

let openURL: jest.SpiedFunction<typeof Linking.openURL>;

beforeEach(async () => {
  mockCalls.length = 0;
  mockBack.mockClear();
  mockPush.mockClear();
  mockParams = { tripId: TRIP };
  mockRespond = reads(() => ok(stopsAnswer));
  await AsyncStorage.clear();
  openURL = jest.spyOn(Linking, 'openURL');
  openURL.mockReset();
  openURL.mockResolvedValue(true);
  jest.replaceProperty(Platform, 'OS', 'android');
});
afterEach(() => jest.restoreAllMocks());

describe('NavigateRoute (M37)', () => {
  it('asks the first time: the title, the apps and the two short lines', async () => {
    await renderWithI18n(<NavigateRoute />);
    expect(await screen.findByRole('header', { name: 'Navigate with' })).toBeOnTheScreen();
    expect(await google()).toBeOnTheScreen();
    expect(await waze()).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Other app, Next stop only' })).toBeOnTheScreen();
    expect(visibleTexts()).toEqual(
      expect.arrayContaining([
        "We'll remember it. You can change it in Settings.",
        'The stop locations go to the app you choose.',
      ]),
    );
    // No "Remember my choice" checkbox (S0-114), and nothing opened yet.
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(openURL).not.toHaveBeenCalled();
    expect(mockCalls.map((c) => c.name)).toEqual(['get_navigation_stops']);
    expect(mockCalls[0]?.args).toEqual({ p_trip_id: TRIP });
  });

  it('offers no "Other app" row on the iPhone', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(<NavigateRoute />);
    await google();
    expect(screen.queryByRole('button', { name: /Other app/ })).toBeNull();
  });

  it('opens Google Maps with every stop, remembers it, and goes back', async () => {
    await renderWithI18n(<NavigateRoute />);
    await fireEvent.press(await google());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(openURL).toHaveBeenCalledTimes(1);
    const url = new URL(String(openURL.mock.calls[0]?.[0]));
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/');
    expect(url.searchParams.get('destination')).toBe('33.86554,35.56346');
    expect(url.searchParams.get('waypoints')).toBe('33.98000,35.62000');
    expect(await AsyncStorage.getItem(NAV_APP_KEY)).toBe('google_maps');
  });

  it('opens Waze at the next stop only', async () => {
    await renderWithI18n(<NavigateRoute />);
    await fireEvent.press(await waze());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(String(openURL.mock.calls[0]?.[0])).toBe(
      'https://waze.com/ul?ll=33.98000%2C35.62000&navigate=yes&utm_source=cousj',
    );
    expect(await AsyncStorage.getItem(NAV_APP_KEY)).toBe('waze');
  });

  it('hands the next stop to any app on Android with the fixed label', async () => {
    await renderWithI18n(<NavigateRoute />);
    await google();
    await fireEvent.press(screen.getByRole('button', { name: 'Other app, Next stop only' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(String(openURL.mock.calls[0]?.[0])).toBe('geo:0,0?q=33.98000,35.62000(Next%20stop)');
    expect(await AsyncStorage.getItem(NAV_APP_KEY)).toBe('other');
  });

  it('never sends a stop label to the app', async () => {
    await renderWithI18n(<NavigateRoute />);
    await fireEvent.press(await google());
    await waitFor(() => expect(openURL).toHaveBeenCalled());
    for (const [url] of openURL.mock.calls) {
      const text = decodeURIComponent(String(url));
      expect(text).not.toMatch(/Maya|Khoury|Jounieh|Kaslik|Mar Roukoz/);
    }
    expect(visibleTexts().join(' ')).not.toMatch(/Maya|Khoury/);
  });

  it('opens the saved app at once, with no sheet and nothing saved again', async () => {
    await AsyncStorage.setItem(NAV_APP_KEY, 'waze');
    const setItem = jest.spyOn(AsyncStorage, 'setItem');
    setItem.mockClear();
    await renderWithI18n(<NavigateRoute />);
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(String(openURL.mock.calls[0]?.[0])).toContain('https://waze.com/ul?ll=33.98000');
    expect(screen.queryByRole('header', { name: 'Navigate with' })).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
  });

  it('hands over once when a row is pressed twice before the app has answered', async () => {
    openURL.mockImplementation(
      () => new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 20)),
    );
    await renderWithI18n(<NavigateRoute />);
    const row = await google();
    const other = await waze();
    await fireEvent.press(row);
    await fireEvent.press(row);
    await fireEvent.press(other);
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(NAV_APP_KEY)).toBe('google_maps');
  });

  it('asks again when the saved app is not one this phone can take', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await AsyncStorage.setItem(NAV_APP_KEY, 'other');
    await renderWithI18n(<NavigateRoute />);
    expect(await screen.findByRole('header', { name: 'Navigate with' })).toBeOnTheScreen();
    expect(openURL).not.toHaveBeenCalled();
  });

  it('keeps the chooser with a sentence when the app cannot open, and saves nothing', async () => {
    openURL.mockRejectedValue(new Error('no app'));
    await renderWithI18n(<NavigateRoute />);
    await fireEvent.press(await waze());
    expect(
      await screen.findByText("Couldn't open that app. Choose another one."),
    ).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(NAV_APP_KEY)).toBeNull();
    // A second app still works from the same sheet.
    openURL.mockResolvedValue(true);
    const again = await google();
    await fireEvent.press(again);
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(await AsyncStorage.getItem(NAV_APP_KEY)).toBe('google_maps');
  });

  it('shows the sentence, not the chooser, when a saved app cannot open', async () => {
    await AsyncStorage.setItem(NAV_APP_KEY, 'waze');
    openURL.mockRejectedValue(new Error('no app'));
    await renderWithI18n(<NavigateRoute />);
    expect(
      await screen.findByText("Couldn't open that app. Choose another one."),
    ).toBeOnTheScreen();
    expect(await google()).toBeOnTheScreen();
    expect(openURL).toHaveBeenCalledTimes(1);
  });

  it('goes back and opens nothing when the sheet is closed', async () => {
    await renderWithI18n(<NavigateRoute />);
    await google();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(openURL).not.toHaveBeenCalled();
  });

  it('goes back once however many times the way out is taken (a second back would pop the trip day too)', async () => {
    // Fault of the full Android run of 24 Dec 2026 (tripday/navigate): after Close the app was on Home, not on the
    // trip day, as if two pages had gone. The sheet may report a dismiss after a close, the button may be tapped
    // twice, the sheet's back handler may follow it: these ways out together pop one page.
    const handlers: (() => unknown)[] = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      handlers.push(handler as () => unknown);
      return { remove: () => undefined };
    });
    await renderWithI18n(<NavigateRoute />);
    await google();
    const close = screen.getByRole('button', { name: 'Close' });
    await fireEvent.press(close);
    await fireEvent.press(close);
    handlers.forEach((handler) => handler());
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('does not go back again when the page was already left while a saved app was opening', async () => {
    // Fault found in review (24 Dec 2026, trip day thread): with a saved app the page is blank until the phone has
    // taken the link. The system back of that moment pops this page; the finished hand-over then called `back`
    // once more and popped the trip day too, ending on Home.
    await AsyncStorage.setItem(NAV_APP_KEY, 'waze');
    let taken: (value: boolean) => void = () => undefined;
    openURL.mockReturnValue(new Promise<boolean>((resolve) => (taken = resolve)));
    const view = await renderWithI18n(<NavigateRoute />);
    await waitFor(() => expect(openURL).toHaveBeenCalledTimes(1));
    await view.unmount(); // the system back, or a swipe: the router has popped this page
    taken(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('does not go back again when the page was left while a chosen app was opening', async () => {
    let taken: (value: boolean) => void = () => undefined;
    openURL.mockReturnValue(new Promise<boolean>((resolve) => (taken = resolve)));
    const view = await renderWithI18n(<NavigateRoute />);
    await fireEvent.press(await waze());
    await waitFor(() => expect(openURL).toHaveBeenCalledTimes(1));
    await view.unmount();
    taken(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockBack).not.toHaveBeenCalled();
    // The phone did take the link, so its name is still remembered.
    expect(await AsyncStorage.getItem(NAV_APP_KEY)).toBe('waze');
  });

  it('says so when no stop is left, and opens nothing', async () => {
    await AsyncStorage.setItem(NAV_APP_KEY, 'waze');
    mockRespond = reads(() => ok({ ...stopsAnswer, stops: [] }));
    await renderWithI18n(<NavigateRoute />);
    expect(await screen.findByText('There is no stop left to navigate to.')).toBeOnTheScreen();
    expect(openURL).not.toHaveBeenCalled();
  });

  it('says so when the trip is not the caller’s to navigate', async () => {
    mockRespond = reads(() => raised('not_found', 404));
    await renderWithI18n(<NavigateRoute />);
    expect(await screen.findByText('There is no stop left to navigate to.')).toBeOnTheScreen();
  });

  it('shows an error with Try again, and reads again on retry', async () => {
    let attempts = 0;
    mockRespond = reads(() => {
      attempts += 1;
      return attempts === 1 ? raised('internal', 500) : ok(stopsAnswer);
    });
    await renderWithI18n(<NavigateRoute />);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    await fireEvent.press(retry);
    expect(await google()).toBeOnTheScreen();
    expect(mockCalls).toHaveLength(2);
  });

  it('reads nothing for an id that is not a UUID', async () => {
    mockParams = { tripId: 'nope' };
    await renderWithI18n(<NavigateRoute />);
    expect(await screen.findByText('There is no stop left to navigate to.')).toBeOnTheScreen();
    expect(mockCalls).toHaveLength(0);
  });
});

describe('NavigateRoute over the trip day (issue 1418, day-safety-8)', () => {
  const before = Platform.OS;
  afterEach(() => {
    Platform.OS = before;
  });

  it.each([
    ['android', false],
    ['ios', true],
  ] as const)('on %s paints a page behind the chooser: %s', async (os, painted) => {
    Platform.OS = os;
    await renderWithI18n(<NavigateRoute />);
    await google();
    const style = screen.getByTestId('tripday.navigate.page').props.style as object;
    expect('backgroundColor' in style).toBe(painted);
  });
});
