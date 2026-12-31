// M17 wired (05 M17; B27 part 2a): the point check and Confirm. Fakes: functions.invoke, the map library, the
// campus list. The points are the fixtures' own.
import type { Campus } from '@cousj/api-client';
import type { Ref } from 'react';
import { act, fireEvent, screen } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AccessibilityInfo, Dimensions, Linking } from 'react-native';
import { notePinConsent } from '../../../lib/pin-consent';
import { takePinResult } from '../../../lib/pin-result';
import { platformLocationPorts } from '../../../map/map-location-ports';
import { setPinStart } from '../pin-start';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { PinPickerRoute } from '../screens/PinPickerRoute';

type Call = { name: string; body: Record<string, unknown>; signal: AbortSignal };
type Answer = { data: unknown; error: unknown; response?: Response };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockBack = jest.fn<undefined, []>();
const mockDismissTo = jest.fn<undefined, [string]>();
const mockEaseTo = jest.fn();
const mockOpenSettings = jest.fn(() => Promise.resolve());
const mockRpcs: { name: string; args: unknown }[] = [];
/** What get_my_recent_pins answers (the server's own shape, newest first); a function for a late or failed read. */
let mockRecent: () => Promise<{ data: unknown; error: unknown }>;
let mockRecentReads = 0;
/** What list_places answers (the server's own shape, by name); a function for a late or failed read. */
let mockPlaces: () => Promise<{ data: unknown; error: unknown }>;
const mockPlaceReads: unknown[] = [];
/** The caller's location_pin consent as list_my_consents gives it; 'unreadable' fails the read. */
let mockConsent: 'granted' | 'withdrawn' | 'none' | 'unreadable';
let mockConsentReads = 0;
/** How many of the next consent calls fail. */
const mockConsentFailures = { remaining: 0 };
const mockGrantHangs = { on: false };
// While `on`, each consent read waits to be released by the test.
const mockGate: { on: boolean; release: (() => void)[] } = { on: false, release: [] };
const mockHeld = <T,>(value: T): Promise<T> =>
  mockGate.on
    ? new Promise((resolve) => mockGate.release.push(() => resolve(value)))
    : Promise.resolve(value);
/** The phone's location, as the map's ports see it. */
const mockLoc = {
  asked: true,
  granted: true,
  grantOnRequest: true,
  position: { lat: 33.9, lng: 35.5, accuracyM: 20 } as {
    lat: number;
    lng: number;
    accuracyM: number;
  } | null,
};
let mockParams: Record<string, string> = {};
let mockCampuses: { status: 'ready'; campuses: Campus[] } | { status: 'loading' };

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../map/map-location-ports', () => ({
  platformLocationPorts: {
    wasAsked: () => Promise.resolve(mockLoc.asked),
    markAsked: () => ((mockLoc.asked = true), Promise.resolve()),
    request: () => ((mockLoc.granted = mockLoc.grantOnRequest), Promise.resolve(mockLoc.granted)),
    check: () => Promise.resolve(mockLoc.granted),
    position: () => Promise.resolve(mockLoc.position),
  },
}));
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  return {
    Map: (props: Record<string, unknown>) => <View testID="maplibre-map" {...props} />,
    Camera: ({ ref }: { ref?: Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({ easeTo: mockEaseTo, zoomTo: jest.fn() }));
      return <View />;
    },
    UserLocation: () => <View testID="user-location" />,
    LocationManager: { requestPermissions: jest.fn() },
  };
});
jest.mock('../../../map/map-config', () => ({
  ...jest.requireActual<object>('../../../map/map-config'),
  useMapUrls: () => ({
    tilesUrl: 'https://t.test/p',
    glyphsUrl: 'https://t.test/f',
    spriteUrl: 'https://t.test/s',
  }),
}));
const mockFlags = { placeSearch: false };
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    // features.place_search, read from app_settings.
    from: () => ({
      select: () => ({
        eq: () => ({
          abortSignal: () => ({
            maybeSingle: () =>
              Promise.resolve({ data: { value: mockFlags.placeSearch }, error: null, status: 200 }),
          }),
        }),
      }),
    }),
    rpc: (name: string, args: unknown) => {
      if (name === 'search_places') {
        const hit = {
          id: 'b9400000-0000-4000-8000-000000000001',
          name: 'Zeb Quarry',
          kind: 'landmark',
          locality: 'Zeb Hills',
          district: 'Metn',
          point: { lat: 34.01, lng: 35.7 },
        };
        return {
          abortSignal: () => Promise.resolve({ data: [hit], error: null, status: 200 }),
        };
      }
      if (name === 'get_my_recent_pins') {
        mockRecentReads += 1;
        return { abortSignal: () => mockRecent() };
      }
      if (name === 'list_places') {
        mockPlaceReads.push(args);
        return { abortSignal: () => mockPlaces() };
      }
      if (name === 'list_my_consents') {
        mockConsentReads += 1;
        const version = mockConsent === 'none' ? null : 'location_pin@v1';
        return {
          abortSignal: () =>
            mockHeld(
              mockConsent === 'unreadable'
                ? { data: null, error: { message: 'Failed to fetch' }, status: 0 }
                : {
                    data: [
                      {
                        purpose: 'location_pin',
                        state: mockConsent,
                        version,
                        at: version === null ? null : '2026-10-12T08:00:00+00:00',
                        current_version: 'location_pin@v1',
                        up_to_date: mockConsent === 'granted',
                      },
                    ],
                    error: null,
                  },
            ),
        };
      }
      mockRpcs.push({ name, args });
      const failing = mockConsentFailures.remaining > 0;
      mockConsentFailures.remaining = Math.max(0, mockConsentFailures.remaining - 1);
      return {
        abortSignal: (signal: AbortSignal) => {
          if (mockGrantHangs.on) {
            return new Promise((resolve) => {
              signal.addEventListener('abort', () =>
                resolve({ data: null, error: { message: 'AbortError' } }),
              );
            });
          }
          // The server keeps a recorded grant: the next read answers it.
          if (!failing) mockConsent = 'granted';
          return Promise.resolve(
            failing
              ? { data: null, error: { message: 'Failed to fetch' } }
              : { data: { purpose: 'location_pin', action: 'grant', recorded: true }, error: null },
          );
        },
      };
    },
    functions: {
      invoke: (name: string, options: { body: Record<string, unknown>; signal: AbortSignal }) => {
        const call = { name, body: options.body, signal: options.signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    },
  }),
}));
jest.mock('../../campuses', () => ({
  useActiveCampuses: () => ({ query: mockCampuses, retry: jest.fn() }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ back: mockBack, dismissTo: mockDismissTo }),
  useLocalSearchParams: () => mockParams,
}));

const HIDDEN = { includeHiddenElements: true };
const CAMPUS: Campus = {
  id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a',
  code: 'CST',
  name: 'Campus des sciences et technologies',
  short_name: 'CST Mar Roukoz',
  aliases: [],
  address: 'Mkalles, Mar Roukoz',
  sort: 1,
};
const DEPARTURE = { purpose: 'departure', direction: 'to_campus', campus: CAMPUS.id };

/** trip-quote's `pin` answer for the snapped point; the fields are the server's. */
const answer = (over: Record<string, unknown> = {}): Answer => ({
  data: {
    snapped: { lat: 33.97515, lng: 35.61231 },
    snap_m: 12,
    place_label: 'Zouk Mosbeh',
    drive_to_campus_s: 1320,
    drive_to_campus_m: 14_200,
    estimated: false,
    places: [],
    ...over,
  },
  error: null,
});
const refusal = (code: string): Answer => ({
  data: null,
  error: { message: 'non-2xx' },
  response: new Response(JSON.stringify({ code: 'PT400', message: code, hint: `errors.${code}` }), {
    status: 400,
  }),
});

/** The i-th call, which the test has made sure exists. */
function nth<T>(list: readonly T[], i: number): T {
  const item = list[i];
  if (item === undefined) throw new Error(`no entry ${String(i)}`);
  return item;
}

const rested = (lat: number, lng: number) =>
  act(() =>
    fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'regionDidChange', {
      nativeEvent: { center: [lng, lat], zoom: 15 },
    }),
  );
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const settle = () => act(() => Promise.resolve());

async function open(params: Record<string, string> = DEPARTURE) {
  mockParams = params;
  return renderWithI18n(<PinPickerRoute />);
}

beforeEach(() => {
  jest.useFakeTimers();
  mockCalls.length = 0;
  mockBack.mockClear();
  mockDismissTo.mockClear();
  mockEaseTo.mockClear();
  mockRpcs.length = 0;
  mockRecentReads = 0;
  mockPlaceReads.length = 0;
  mockPlaces = () => Promise.resolve({ data: [], error: null });
  mockRecent = () => Promise.resolve({ data: [], error: null });
  mockConsentFailures.remaining = 0;
  mockFlags.placeSearch = false;
  mockConsent = 'none';
  mockConsentReads = 0;
  mockGrantHangs.on = false;
  mockGate.on = false;
  mockGate.release.length = 0;
  notePinConsent('allowed');
  Object.assign(mockLoc, {
    asked: true,
    granted: true,
    grantOnRequest: true,
    position: { lat: 33.9, lng: 35.5, accuracyM: 20 },
  });
  jest.spyOn(Linking, 'openSettings').mockImplementation(mockOpenSettings);
  mockCampuses = { status: 'ready', campuses: [CAMPUS] };
  mockRespond = () => Promise.resolve(answer());
  takePinResult('departure');
  takePinResult('pickup');
  setPinStart('departure', null);
  setPinStart('pickup', null);
  return AsyncStorage.clear();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  mockOpenSettings.mockClear();
});

/** The text size of most phones: the question is a card over the map. */
const normalText = () =>
  jest
    .spyOn(Dimensions, 'get')
    .mockReturnValue({ width: 360, height: 800, scale: 2, fontScale: 1 });

describe('the point check', () => {
  it('asks trip-quote in mode pin, and nothing but the point, 400 ms after the map rests', async () => {
    await open();
    await rested(33.975123, 35.612344);
    await wait(399);
    expect(mockCalls).toHaveLength(0);
    await wait(1);
    expect(nth(mockCalls, 0)).toEqual({
      name: 'trip-quote',
      body: {
        mode: 'pin',
        campus_id: CAMPUS.id,
        direction: 'to_campus',
        purpose: 'departure',
        point: { lat: 33.97512, lng: 35.61234 },
      },
      signal: expect.any(AbortSignal) as AbortSignal,
    });
  });

  it('checks the first point too; shows the place, the drive from the campus and a 60 m move to the road', async () => {
    mockRespond = () => Promise.resolve(answer({ snap_m: 60 }));
    await open({ purpose: 'dropoff', direction: 'from_campus', campus: CAMPUS.id });
    await wait(400);
    await settle();
    expect(mockCalls).toHaveLength(1);
    expect(screen.getByText("We'll use the nearest road point (60 m away).")).toBeOnTheScreen();
    expect(screen.getByText('Near Zouk Mosbeh')).toBeOnTheScreen();
    expect(screen.getByText('22 min from CST Mar Roukoz')).toBeOnTheScreen();
    expect(visibleTexts().join(' ')).not.toMatch(/\d+\.\d{3,}/);
  });
});

describe('the sheet while it checks and when it is refused', () => {
  it('keeps Confirm busy while the check runs, so a press hands nothing back', async () => {
    mockRespond = () => new Promise(() => undefined);
    await open();
    await wait(400);
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm this point' }));
    expect(takePinResult('departure')).toBeNull();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it.each([
    ['pin_off_road', "We can't find a road route from this point. Move the pin closer to a road."],
    ['pin_out_of_area', 'This point is outside the area CoUSJ serves for now.'],
  ])(
    'says a %s point in the refusal’s words, keeps Confirm off, and clears it once the pin moves',
    async (code, words) => {
      mockRespond = (call) => Promise.resolve(call === mockCalls[0] ? refusal(code) : answer());
      await open();
      await wait(400);
      await settle();
      expect(screen.getByText(words)).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Confirm this point' }));
      expect(takePinResult('departure')).toBeNull();
      await rested(33.9801, 35.6102);
      await wait(400);
      await settle();
      expect(screen.queryByText(words)).toBeNull();
      expect(screen.getByText('Near Zouk Mosbeh')).toBeOnTheScreen();
    },
  );
});

describe('Confirm', () => {
  it('checks a home point as a pickup, the server knowing no home purpose (02 S0-124b)', async () => {
    await open({ purpose: 'home', direction: 'to_campus', campus: CAMPUS.id });
    await wait(400);
    await settle();
    expect(nth(mockCalls, 0)).toMatchObject({
      body: { purpose: 'pickup', direction: 'to_campus' },
    });
    expect(
      screen.getByText(/^Only you see your home point\..*rather than your front door/),
    ).toBeOnTheScreen();
  });

  it('hands the snapped point, its place and the drive back for the purpose, then goes back', async () => {
    await open({ purpose: 'pickup', direction: 'to_campus', campus: CAMPUS.id });
    await wait(400);
    await settle();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm this point' }));
    expect(takePinResult('departure')).toBeNull();
    expect(takePinResult('pickup')).toEqual({
      lat: 33.97515,
      lng: 35.61231,
      label: 'Zouk Mosbeh',
      driveToCampusS: 1320,
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('with no road point (routing down): no nearest-road line, the drive shown, the pin’s own point handed back', async () => {
    mockRespond = () => Promise.resolve(answer({ snapped: null, snap_m: null, estimated: true }));
    await open();
    await rested(33.975123, 35.612344);
    await wait(400);
    await settle();
    expect(screen.queryByText(/nearest road point/)).toBeNull();
    expect(screen.getByText('22 min to CST Mar Roukoz')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm this point' }));
    expect(takePinResult('departure')).toMatchObject({ lat: 33.97512, lng: 35.61234 });
  });
});

describe('the link and the rest of the screen', () => {
  const INVALID = "Something here isn't valid. Check it and try again.";

  it.each([
    { ...DEPARTURE, campus: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a' },
    { ...DEPARTURE, purpose: 'meeting' },
    { purpose: 'departure', direction: 'to_campus' },
  ])('asks nothing for a link or a campus that is not valid (%j)', async (params) => {
    await open(params);
    await wait(1000);
    expect(mockCalls).toHaveLength(0);
    expect(screen.getByText(INVALID)).toBeOnTheScreen();
  });

  it('goes back from Back', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

const USE = () => screen.getByRole('button', { name: 'Use my location' });
const press = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await settle();
  await settle();
};

describe('Use my location (05 §10.1; 08 L-2)', () => {
  it('centres the map on the position the phone gives, with no prompt', async () => {
    await open();
    await fireEvent.press(USE());
    await settle();
    await settle();
    expect(mockEaseTo).toHaveBeenCalledWith({ center: [35.5, 33.9], duration: 300 });
    expect(screen.queryByText(/Approximate location/)).toBeNull();
    expect(screen.queryByTestId('map-location-explainer', HIDDEN)).toBeNull();
    expect(USE()).toBeEnabled();
  });

  // Review round 1 (M2): a consent that failed, or a permission given in the OS settings, is still recorded.
  it('records the consent at the first use even with the permission already there, again at the next use if that failed, then no more', async () => {
    mockConsentFailures.remaining = 1;
    await open();
    await fireEvent.press(USE());
    await settle();
    await settle();
    expect(mockRpcs).toHaveLength(1);
    await fireEvent.press(USE());
    await settle();
    await settle();
    expect(mockRpcs).toHaveLength(2);
    await fireEvent.press(USE());
    await settle();
    await settle();
    expect(mockRpcs).toHaveLength(2);
  });

  it('asks the map for the position when it opens (the one explainer), and records the consent once on the first grant', async () => {
    normalText(); // Jest's own default is 200 %, where the question is a dialog
    Object.assign(mockLoc, { asked: false, granted: false });
    await open();
    await settle();
    await settle();
    await settle();
    // It starts under the Back button, never over its words (M17).
    expect(screen.getByTestId('map-location-explainer', HIDDEN)).toHaveStyle({ top: 64 });
    await press('Continue');
    expect(mockRpcs).toEqual([
      {
        name: 'record_consent',
        args: { p_purpose: 'location_pin', p_text_version: 'location_pin@v1', p_action: 'grant' },
      },
    ]);
    await fireEvent.press(USE());
    await settle();
    await settle();
    expect(mockRpcs).toHaveLength(1);
  });

  it('after a refusal at the door, a tap on the button explains again and records the consent on a grant', async () => {
    Object.assign(mockLoc, { asked: true, granted: false });
    await open();
    await fireEvent.press(USE());
    await settle();
    await press('Continue');
    expect(mockEaseTo).toHaveBeenCalledTimes(1);
    expect(mockRpcs.map((r) => r.name)).toEqual(['record_consent']);
  });

  it('says when the position is only approximate, and still centres', async () => {
    mockLoc.position = { lat: 33.9, lng: 35.5, accuracyM: 3000 };
    await open();
    await fireEvent.press(USE());
    await settle();
    await settle();
    expect(
      screen.getByText('Approximate location: move the pin to the exact corner.'),
    ).toBeOnTheScreen();
    expect(mockEaseTo).toHaveBeenCalledTimes(1);
  });

  it('a refused permission opens the S-PERM sheet with Open settings and Close, and the tools still work', async () => {
    Object.assign(mockLoc, { granted: false, grantOnRequest: false });
    await open();
    await fireEvent.press(USE());
    await settle();
    await press('Continue');
    expect(
      screen.getByText(
        'Location is off for CoUSJ. You can still tap the map or pick a common spot.',
      ),
    ).toBeOnTheScreen();
    expect(mockEaseTo).not.toHaveBeenCalled();
    expect(mockRpcs).toHaveLength(0);
    await press('Open settings');
    expect(mockOpenSettings).toHaveBeenCalledTimes(1);
    await press('Close');
    expect(screen.queryByText(/Location is off for CoUSJ/)).toBeNull();
    await rested(33.9801, 35.6102);
    await wait(400);
    await settle();
    expect(screen.getByText('Near Zouk Mosbeh')).toBeOnTheScreen();
  });

  it('with location services off (no position), says to turn them on', async () => {
    mockLoc.position = null;
    await open();
    await fireEvent.press(USE());
    await settle();
    await settle();
    expect(screen.getByText('Turn on location services')).toBeOnTheScreen();
  });

  it('never sends the position anywhere: the only call is the pin check, with the pin’s own point', async () => {
    await open();
    await fireEvent.press(USE());
    await settle();
    await settle();
    await wait(400);
    await settle();
    const sent = JSON.stringify(mockCalls.map((c) => c.body));
    expect(sent).not.toContain('33.9,');
    expect(sent).not.toContain('accuracy');
  });
});

// 08 §6: a withdrawn location_pin consent stays withdrawn until the member gives it again in the app.
describe('Use my location after the consent was withdrawn', () => {
  const SHEET_TITLE = 'Use your location again?';
  const sheet = () => screen.queryByRole('header', { name: SHEET_TITLE });
  const openPicker = async () => {
    const position = jest.fn(() => Promise.resolve(mockLoc.position));
    jest.spyOn(platformLocationPorts, 'position').mockImplementation(position);
    await open();
    await settle();
    await settle();
    await settle();
    return position;
  };

  beforeEach(() => {
    mockConsent = 'withdrawn';
  });

  it('asks nothing, draws no dot and records nothing when the picker opens', async () => {
    Object.assign(mockLoc, { asked: false, granted: false });
    const position = await openPicker();
    expect(mockConsentReads).toBe(1);
    expect(screen.queryByTestId('map-location-explainer', HIDDEN)).toBeNull();
    expect(sheet()).toBeNull();
    expect(position).not.toHaveBeenCalled();
    expect(mockRpcs).toHaveLength(0);
  });

  it('asks again in the app at a press, and Not now reads and records nothing', async () => {
    const position = await openPicker();
    await press('Use my location');
    expect(sheet()).toBeOnTheScreen();
    expect(screen.getByText(/You turned this off in Privacy/)).toBeOnTheScreen();
    await press('Not now');
    expect(position).not.toHaveBeenCalled();
    expect(mockEaseTo).not.toHaveBeenCalled();
    expect(mockRpcs).toHaveLength(0);
    expect(USE()).toBeEnabled();
  });

  it('records the grant once the member agrees, and only then reads the position', async () => {
    const position = await openPicker();
    await press('Use my location');
    expect(position).not.toHaveBeenCalled();
    await press('Agree');
    expect(mockRpcs).toEqual([
      {
        name: 'record_consent',
        args: { p_purpose: 'location_pin', p_text_version: 'location_pin@v1', p_action: 'grant' },
      },
    ]);
    expect(position).toHaveBeenCalledTimes(1);
    expect(mockEaseTo).toHaveBeenCalledWith({ center: [35.5, 33.9], duration: 300 });
    await press('Use my location');
    expect(sheet()).toBeNull();
    expect(position).toHaveBeenCalledTimes(2);
    expect(mockRpcs).toHaveLength(1);
  });

  it('reads no position when the grant cannot be recorded, and says why', async () => {
    mockConsentFailures.remaining = 1;
    const position = await openPicker();
    await press('Use my location');
    await press('Agree');
    expect(position).not.toHaveBeenCalled();
    expect(mockEaseTo).not.toHaveBeenCalled();
    expect(screen.getByTestId('pin-consent-refusal', HIDDEN)).toBeOnTheScreen();
    expect(USE()).toBeEnabled();
  });

  it('reads the consent again when it could not be read, and reads no position if that fails too', async () => {
    mockConsent = 'unreadable';
    const position = await openPicker();
    await press('Use my location');
    expect(mockConsentReads).toBe(2);
    expect(position).not.toHaveBeenCalled();
    expect(screen.getByTestId('pin-consent-refusal', HIDDEN)).toBeOnTheScreen();
    expect(mockRpcs).toHaveLength(0);
    mockConsent = 'granted';
    await press('Use my location');
    expect(position).toHaveBeenCalledTimes(1);
  });
});

describe('the privacy tip', () => {
  const HINT = /Choose a nearby corner or landmark/;

  it('is open the first 3 times for a purpose, then the About this point row', async () => {
    for (let i = 0; i < 3; i += 1) {
      const view = await open();
      await settle();
      await settle();
      expect(screen.getByText(HINT)).toBeOnTheScreen();
      await view.unmount();
    }
    await open();
    await settle();
    await settle();
    expect(screen.queryByText(HINT)).toBeNull();
    await press('About this point');
    expect(screen.getByText(HINT)).toBeOnTheScreen();
  });
});

describe('where the map opens', () => {
  it('opens on the confirmed point the caller held for this purpose, and checks that point', async () => {
    setPinStart('departure', { lat: 33.97512, lng: 35.61234 });
    await open();
    await wait(400);
    expect(nth(mockCalls, 0).body).toMatchObject({ point: { lat: 33.97512, lng: 35.61234 } });
  });

  it('takes the held point once, and not for another purpose', async () => {
    setPinStart('pickup', { lat: 33.97512, lng: 35.61234 });
    await open();
    await wait(400);
    expect(nth(mockCalls, 0).body).toMatchObject({ point: { lat: 33.8938, lng: 35.5018 } });
  });

  it('never opens on the device position unasked', async () => {
    await open();
    await wait(400);
    expect(nth(mockCalls, 0).body).toMatchObject({ point: { lat: 33.8938, lng: 35.5018 } });
    expect(mockEaseTo).not.toHaveBeenCalled();
  });
});

describe('Try again after a failed check', () => {
  it('shows Try again for a network failure and asks again for the same point', async () => {
    mockRespond = (call) =>
      Promise.resolve(
        call === mockCalls[0] ? { data: null, error: { message: 'Failed to fetch' } } : answer(),
      );
    await open();
    await wait(400);
    await settle();
    expect(screen.getByRole('button', { name: /Try again/ })).toBeOnTheScreen();
    await press(/Try again/);
    await wait(400);
    await settle();
    expect(mockCalls).toHaveLength(2);
    expect(nth(mockCalls, 1).body).toEqual(nth(mockCalls, 0).body);
    expect(screen.getByText('Near Zouk Mosbeh')).toBeOnTheScreen();
  });

  it('offers no Try again for a refused point', async () => {
    mockRespond = () => Promise.resolve(refusal('pin_off_road'));
    await open();
    await wait(400);
    await settle();
    expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull();
  });
});

describe('returnTo', () => {
  it('goes to the app path after Confirm, instead of back', async () => {
    await open({ ...DEPARTURE, returnTo: '/publish' });
    await wait(400);
    await settle();
    await press('Confirm this point');
    expect(mockDismissTo).toHaveBeenCalledWith('/publish');
    expect(mockBack).not.toHaveBeenCalled();
    expect(takePinResult('departure')).not.toBeNull();
  });

  it.each(['https://evil.test/x', '//evil.test', 'javascript:alert(1)', '/pin'])(
    'falls back to going back for %s',
    async (returnTo) => {
      await open({ ...DEPARTURE, returnTo });
      await wait(400);
      await settle();
      await press('Confirm this point');
      expect(mockDismissTo).not.toHaveBeenCalled();
      expect(mockBack).toHaveBeenCalledTimes(1);
    },
  );
});

describe('the newest recent pin as the start point', () => {
  const recent = (label: string, lat: number, lng: number) => ({
    label,
    point: { lat, lng },
    last_used_at: '2026-12-16T07:30:00+02:00',
  });

  it('centres the map on the newest of the member’s recent pins when nothing else is held', async () => {
    mockRecent = () =>
      Promise.resolve({
        data: [recent('Kaslik', 33.98, 35.61), recent('Zouk', 33.97, 35.6)],
        error: null,
      });
    await open();
    await settle();
    await settle();
    expect(mockRecentReads).toBe(1);
    expect(mockEaseTo).toHaveBeenCalledWith({ center: [35.61, 33.98], duration: 300 });
    expect(mockEaseTo).toHaveBeenCalledTimes(1);
  });

  it('keeps the held point as the start: the recent pins still fill the Recent list, the map stays', async () => {
    mockRecent = () => Promise.resolve({ data: [recent('Kaslik', 33.98, 35.61)], error: null });
    setPinStart('departure', { lat: 33.97512, lng: 35.61234 });
    await open();
    await settle();
    await settle();
    expect(screen.getByRole('button', { name: 'Kaslik' })).toBeOnTheScreen();
    expect(mockEaseTo).not.toHaveBeenCalled();
  });

  it('leaves the map where the member already moved it', async () => {
    let answer: (value: { data: unknown; error: unknown }) => void = () => undefined;
    mockRecent = () => new Promise((resolve) => (answer = resolve));
    await open();
    await rested(33.99, 35.64);
    answer({ data: [recent('Kaslik', 33.98, 35.61)], error: null });
    await settle();
    await settle();
    expect(mockEaseTo).not.toHaveBeenCalled();
  });

  it.each([
    ['none', () => Promise.resolve({ data: [], error: null })],
    ['a failed read', () => Promise.resolve({ data: null, error: { message: 'Failed to fetch' } })],
  ])('keeps the first start and shows nothing for %s', async (_name, read) => {
    mockRecent = read;
    await open();
    await settle();
    await settle();
    expect(mockEaseTo).not.toHaveBeenCalled();
    expect(screen.queryByText(/Something went wrong|connection/i)).toBeNull();
  });
});

describe('Common spots and Recent (05 M17)', () => {
  const place = (id: string, name: string, lat: number, lng: number) => ({
    id,
    name,
    kind: 'landmark',
    point: { lat, lng },
  });
  const SPOTS = [
    place('5a1c2f10-0000-4000-8000-000000000001', 'Zouk Mikael exit', 33.9751, 35.6123),
    place('5a1c2f10-0000-4000-8000-000000000002', 'Kaslik roundabout', 33.9856, 35.6211),
  ];
  const RECENT = [
    {
      label: 'Near Jounieh',
      point: { lat: 33.98, lng: 35.62 },
      last_used_at: '2026-12-16T07:30:00+02:00',
    },
    {
      label: 'Near Zouk',
      point: { lat: 33.97, lng: 35.6 },
      last_used_at: '2026-12-15T07:30:00+02:00',
    },
  ];

  it('reads the campus’s places once, for the campus in the link, and lists them by name', async () => {
    mockPlaces = () => Promise.resolve({ data: SPOTS, error: null });
    await open();
    await settle();
    await settle();
    expect(mockPlaceReads).toEqual([{ p_campus_id: CAMPUS.id }]);
    expect(screen.getByRole('header', { name: 'Common spots' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Zouk Mikael exit' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Kaslik roundabout' })).toBeOnTheScreen();
  });

  it('reads no places for a campus that is not an active one', async () => {
    await open({ ...DEPARTURE, campus: '11111111-1111-4111-8111-111111111111' });
    await settle();
    expect(mockPlaceReads).toEqual([]);
  });

  it('lists the recent pins by their labels, newest first, under Recent', async () => {
    mockRecent = () => Promise.resolve({ data: RECENT, error: null });
    await open();
    await settle();
    await settle();
    expect(screen.getByRole('header', { name: 'Recent' })).toBeOnTheScreen();
    const texts = visibleTexts();
    expect(texts.indexOf('Near Jounieh')).toBeGreaterThan(-1);
    expect(texts.indexOf('Near Jounieh')).toBeLessThan(texts.indexOf('Near Zouk'));
  });

  it('a row centres the map on its point, then the check runs for that point as for a tap', async () => {
    mockPlaces = () => Promise.resolve({ data: SPOTS, error: null });
    await open();
    await settle();
    await settle();
    await fireEvent.press(screen.getByRole('button', { name: 'Kaslik roundabout' }));
    expect(mockEaseTo).toHaveBeenLastCalledWith({ center: [35.6211, 33.9856], duration: 300 });
    await rested(33.9856, 35.6211);
    await wait(400);
    expect(nth(mockCalls, mockCalls.length - 1).body).toMatchObject({
      mode: 'pin',
      point: { lat: 33.9856, lng: 35.6211 },
    });
  });

  it('a recent row centres the map too, and the newest recent pin no longer moves it after that', async () => {
    let answerRecent: (value: { data: unknown; error: unknown }) => void = () => undefined;
    mockPlaces = () => Promise.resolve({ data: SPOTS, error: null });
    mockRecent = () => new Promise((resolve) => (answerRecent = resolve));
    await open();
    await settle();
    await settle();
    await fireEvent.press(screen.getByRole('button', { name: 'Zouk Mikael exit' }));
    answerRecent({ data: RECENT, error: null });
    await settle();
    await settle();
    expect(mockEaseTo).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Near Zouk' }));
    expect(mockEaseTo).toHaveBeenLastCalledWith({ center: [35.6, 33.97], duration: 300 });
  });

  it('pressing the same row twice centres twice', async () => {
    mockPlaces = () => Promise.resolve({ data: SPOTS, error: null });
    await open();
    await settle();
    await settle();
    await fireEvent.press(screen.getByRole('button', { name: 'Kaslik roundabout' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Kaslik roundabout' }));
    expect(mockEaseTo).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a failed read', () => Promise.resolve({ data: null, error: { message: 'Failed to fetch' } })],
    ['a malformed answer', () => Promise.resolve({ data: [{ id: 'x' }], error: null })],
    ['no places', () => Promise.resolve({ data: [], error: null })],
  ])(
    'shows no Common spots for %s, and says nothing wrong: the map still works',
    async (_n, read) => {
      mockPlaces = read;
      await open();
      await settle();
      await settle();
      expect(screen.queryByRole('header', { name: 'Common spots' })).toBeNull();
      expect(screen.queryByText(/Something went wrong|connection/i)).toBeNull();
    },
  );

  it('never logs or shows a coordinate from either list', async () => {
    mockPlaces = () => Promise.resolve({ data: SPOTS, error: null });
    mockRecent = () => Promise.resolve({ data: RECENT, error: null });
    await open();
    await settle();
    await settle();
    expect(visibleTexts().join(' ')).not.toMatch(/33\.9|35\.6/);
  });
});

// A withdrawal learned while the picker is open, a slow or lost answer, and no connection (08 §6).
describe('the consent while the picker is open', () => {
  const dot = () => screen.queryByTestId('user-location', HIDDEN);
  const spyPosition = () => {
    const position = jest.fn(() => Promise.resolve(mockLoc.position));
    jest.spyOn(platformLocationPorts, 'position').mockImplementation(position);
    return position;
  };
  const openSettled = async () => {
    await open();
    await settle();
    await settle();
    await settle();
  };

  it('a withdrawal noted while it is open takes the dot away, and a press asks again', async () => {
    mockConsent = 'granted';
    const position = spyPosition();
    await openSettled();
    expect(dot()).not.toBeNull();
    mockConsent = 'withdrawn';
    await act(() => notePinConsent('withdrawn'));
    expect(dot()).toBeNull();
    position.mockClear();
    mockRpcs.length = 0;
    await press('Use my location');
    expect(screen.getByRole('header', { name: 'Use your location again?' })).toBeOnTheScreen();
    expect(position).not.toHaveBeenCalled();
    expect(mockRpcs).toHaveLength(0);
  });

  it('a press reads the consent again, so a withdrawal made elsewhere is not overwritten', async () => {
    mockConsent = 'granted';
    const position = spyPosition();
    await openSettled();
    mockConsent = 'withdrawn';
    position.mockClear();
    mockRpcs.length = 0;
    await press('Use my location');
    expect(screen.getByRole('header', { name: 'Use your location again?' })).toBeOnTheScreen();
    expect(dot()).toBeNull();
    expect(position).not.toHaveBeenCalled();
    expect(mockRpcs).toHaveLength(0);
  });

  it('a press before the first read answers keeps the explainer of a member who never withdrew', async () => {
    normalText(); // Jest's own default is 200 %, where the question is a dialog
    Object.assign(mockLoc, { asked: false, granted: false });
    const position = spyPosition();
    mockGate.on = true;
    await open();
    await fireEvent.press(USE());
    await settle();
    await act(() => Promise.resolve(mockGate.release[0]?.()));
    await settle();
    await settle();
    expect(screen.getByTestId('map-location-explainer', HIDDEN)).toBeOnTheScreen();
    mockGate.on = false;
    await act(() => Promise.resolve(mockGate.release[1]?.()));
    await settle();
    await settle();
    // It starts under the Back button, never over its words (M17).
    expect(screen.getByTestId('map-location-explainer', HIDDEN)).toHaveStyle({ top: 64 });
    await press('Continue');
    expect(position).toHaveBeenCalled();
  });

  it('gives up on a grant that never answers after 10 s, and frees the sheet', async () => {
    mockConsent = 'withdrawn';
    const position = spyPosition();
    await openSettled();
    await press('Use my location');
    mockGrantHangs.on = true;
    await press('Agree');
    await wait(10_000);
    await settle();
    await settle();
    expect(screen.queryByRole('header', { name: 'Use your location again?' })).toBeNull();
    expect(screen.getByTestId('pin-consent-refusal', HIDDEN)).toBeOnTheScreen();
    expect(position).not.toHaveBeenCalled();
    expect(USE()).toBeEnabled();
  });

  it('gives up on the record after a use too, so a later use records it', async () => {
    spyPosition();
    mockGrantHangs.on = true;
    await openSettled();
    await press('Use my location');
    const sent = mockRpcs.length;
    expect(sent).toBeGreaterThan(0);
    await wait(10_000);
    await settle();
    await settle();
    mockGrantHangs.on = false;
    await press('Use my location');
    expect(mockRpcs.length).toBeGreaterThan(sent);
  });

  it('closes a waiting explainer on a withdrawal, so nothing is read or recorded', async () => {
    Object.assign(mockLoc, { asked: false, granted: false });
    const position = spyPosition();
    mockConsent = 'unreadable';
    await openSettled();
    mockConsent = 'granted';
    await press('Use my location');
    expect(screen.getByTestId('map-location-explainer', HIDDEN)).toBeOnTheScreen();
    mockRpcs.length = 0;
    mockConsent = 'withdrawn';
    await act(() => notePinConsent('withdrawn'));
    await settle();
    expect(screen.queryByTestId('map-location-explainer', HIDDEN)).toBeNull();
    expect(position).not.toHaveBeenCalled();
    expect(mockRpcs).toHaveLength(0);
    expect(USE()).toBeEnabled();
  });

  it('drops a fix that arrives after a withdrawal: no move, no grant', async () => {
    mockConsent = 'granted';
    let arrive: () => void = () => undefined;
    const position = jest.fn(
      () =>
        new Promise<typeof mockLoc.position>((resolve) => {
          arrive = () => resolve(mockLoc.position);
        }),
    );
    jest.spyOn(platformLocationPorts, 'position').mockImplementation(position);
    await openSettled();
    mockRpcs.length = 0;
    await press('Use my location');
    expect(position).toHaveBeenCalled();
    mockConsent = 'withdrawn';
    await act(() => notePinConsent('withdrawn'));
    mockEaseTo.mockClear();
    await act(() => Promise.resolve(arrive()));
    await settle();
    expect(mockEaseTo).not.toHaveBeenCalled();
    expect(mockRpcs).toHaveLength(0);
    expect(USE()).toBeEnabled();
  });

  it('says there is no connection when the consent cannot be read for that', async () => {
    mockConsent = 'unreadable';
    spyPosition();
    await openSettled();
    await press('Use my location');
    expect(
      screen.getByText('No connection. Check your network and try again.', HIDDEN),
    ).toBeOnTheScreen();
  });
});

describe('M17, when the sheet opens at full (05 M17 States and Accept)', () => {
  beforeEach(() => {
    mockCampuses = { status: 'ready', campuses: [CAMPUS] };
  });
  afterEach(() => jest.restoreAllMocks());

  it('with a screen reader on, so the lists are there without a drag', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    await open();
    expect(await screen.findByRole('button', { name: 'Show less' })).toBeOnTheScreen();
  });

  it('when the map cannot load: "Map unavailable" and the lists', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    await open();
    await act(async () => {
      await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'didFailLoadingMap');
    });
    expect(screen.getByText('Map unavailable')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Show less' })).toBeOnTheScreen();
  });

  it('with no map, a row of the lists still sets the point that is checked and confirmed', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    mockPlaces = () =>
      Promise.resolve({
        data: [
          {
            id: '5a1c2f10-0000-4000-8000-000000000002',
            name: 'Kaslik roundabout',
            kind: 'landmark',
            point: { lat: 33.9856, lng: 35.6211 },
          },
        ],
        error: null,
      });
    await open();
    await settle();
    await settle();
    await act(async () => {
      await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'didFailLoadingMap');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Kaslik roundabout' }));
    // No camera answers: nothing rests, and the check still runs for the row's point.
    await wait(400);
    expect(nth(mockCalls, mockCalls.length - 1).body).toMatchObject({
      mode: 'pin',
      point: { lat: 33.9856, lng: 35.6211 },
    });
  });

  it('a map that fails while the location explainer is up does not paint over its buttons', async () => {
    normalText(); // the card over the map is what could be painted over
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    Object.assign(mockLoc, { asked: false, granted: false });
    await open();
    await settle();
    await settle();
    await settle();
    await act(async () => {
      await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'didFailLoadingMap');
    });
    const order = JSON.stringify(screen.toJSON());
    expect(order.indexOf('"map-unavailable"')).toBeGreaterThan(-1);
    expect(order.indexOf('"map-unavailable"')).toBeLessThan(
      order.indexOf('"map-location-explainer"'),
    );
  });

  it('with no map, "Use my location" still sets the point that is checked', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
    Object.assign(mockLoc, { asked: true, granted: true });
    mockLoc.position = { lat: 33.9, lng: 35.5, accuracyM: 5 };
    await open();
    await settle();
    await settle();
    await act(async () => {
      await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'didFailLoadingMap');
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Use my location' }));
    await settle();
    await settle();
    await wait(400);
    expect(nth(mockCalls, mockCalls.length - 1).body).toMatchObject({
      mode: 'pin',
      point: { lat: 33.9, lng: 35.5 },
    });
  });
});

describe('the place-name search (B94)', () => {
  it('is not there while features.place_search is off', async () => {
    await open();
    await settle();
    expect(screen.queryByLabelText('Search for a place')).toBeNull();
  });

  it('moves the map to the place picked, and keeps the back button', async () => {
    mockFlags.placeSearch = true;
    await open();
    await settle();
    expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Search for a place'), 'zeb');
    await wait(400);
    await settle();
    mockEaseTo.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: 'Zeb Quarry, Zeb Hills' }));
    await settle();
    expect(mockEaseTo).toHaveBeenCalledWith(
      expect.objectContaining({ center: [35.7, 34.01] }) as object,
    );
    expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
  });
});
