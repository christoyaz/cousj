// M36 Trip day, the driver's view (B38 part 1c): the route reads get_trip and shows the next stop at the peek,
// the other stops at half and the ActionBar below; every tap sends one fresh event id. The Supabase client is a fake.
import { createElement, Fragment, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, BackHandler, Dimensions } from 'react-native';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { resetConnection, setConnection } from '../../../lib/connection';
import { TripDayRoute } from '../screens/TripDayRoute';
import * as ribbon from '../../../ui/RibbonFrame';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown> };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockPush = jest.fn<undefined, [unknown]>();
const mockBack = jest.fn();
let mockKeys = 0;
let mockNow = new Date('2026-12-18T07:00:00+02:00');
// A modal sheet that says it is closed only when the test lets its closing animation end.
let mockHoldDismiss = false;
let mockFinishDismiss: (() => void) | undefined;
function MockBottomSheetModal({
  ref,
  children,
  onDismiss,
}: {
  ref?: Ref<unknown>;
  children?: ReactNode;
  onDismiss?: () => void;
}) {
  useImperativeHandle(ref, () => ({
    present: jest.fn(),
    dismiss: () => {
      if (mockHoldDismiss) mockFinishDismiss = onDismiss;
      else onDismiss?.();
    },
  }));
  return createElement(Fragment, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  __esModule: true,
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));

jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
// Live sharing (live-start.test.ts) is mocked: its ports reach expo-location and the realtime client.
const mockBegin = jest.fn<Promise<unknown>, [string]>();
const mockEnd = jest.fn<Promise<void>, [string]>();
// What a screen reads of it (useLiveSharing): the trip shared now, and why sharing last stopped by itself.
let mockSharingTrip: string | undefined;
let mockStop: 'expired' | 'restart_failed' | 'ended' | undefined;
jest.mock('../../live/live-start', () => ({
  beginLiveSharing: (tripId: string) => mockBegin(tripId),
  endLiveSharing: (tripId: string) => mockEnd(tripId),
  liveSharingTripId: () => mockSharingTrip,
  liveStopReason: () => mockStop,
  liveEarlyArrival: () => false,
  clearLiveStop: () => {
    mockStop = undefined;
  },
  subscribeLiveSharing: () => () => undefined,
}));
// M38 over the day (the consent asked again at Start trip): the notice is a fake; the sheet is the global mock.
const NOTICE = {
  kind: 'live_location_notice',
  version: 'live_location@v2',
  title: 'Live location',
  bodyMd: 'To offer rides, you share your live location while you drive.',
  publishedAt: '2026-12-01T08:00:00Z',
};
jest.mock('../../legal', () => ({
  ...jest.requireActual<object>('../../legal'),
  useLegalDocument: () => ({ query: { status: 'ready', document: NOTICE }, retry: jest.fn() }),
}));
jest.mock('../useNow', () => ({ useNow: () => mockNow }));
// features.urgence (B79) is useEmergency's (its own test): here the test sets it.
let mockUrgence: 'on' | 'off' = 'off';
jest.mock('../../emergency/useEmergency', () => ({
  useEmergency: () => ({ status: mockUrgence, numbers: [] }),
}));
// The live refresh joins trip:<id> (useTripTopic.test.tsx); here the test fires its callback.
let mockTopicChanged: (() => void) | undefined;
const mockTopicTrip = jest.fn<undefined, [string]>();
jest.mock('../useTripTopic', () => ({
  useTripTopic: (tripId: string, onChanged: () => void) => {
    mockTopicTrip(tripId);
    mockTopicChanged = onChanged;
  },
}));
const mockMapStops = jest.fn<undefined, [number]>();
const mockMapChips = jest.fn<undefined, [string[]]>();
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    RouteMap: ({ stops, chips }: { stops: unknown[]; chips: { text: string }[] }) => {
      mockMapStops(stops.length);
      mockMapChips(chips.map((chip) => chip.text));
      return <View testID="route-map" />;
    },
  };
});
// The contest window the absent sheet says (app_settings `contest.window`, in minutes; null = the read fails).
let mockContestWindow: number | null = 1440;
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        const call = { name, args };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
    from: () => ({
      select: () => ({
        eq: () => ({
          abortSignal: () =>
            Promise.resolve(
              mockContestWindow === null
                ? { data: null, error: { message: 'TypeError: Network request failed' }, status: 0 }
                : { data: [{ value: mockContestWindow }], error: null, status: 200 },
            ),
        }),
      }),
    }),
  }),
}));
let mockFocused = true;
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useIsFocused: () => mockFocused,
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => ({ tripId: TRIP }),
  Redirect: ({ href }: { href: unknown }) => {
    mockPush(href);
    return null;
  },
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const CAMPUS = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const T = (hhmm: string) => `2026-12-18T${hhmm}:00+02:00`;

const OTHER = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const stop = (seq: number, kind: string, label: string, eta: string) => ({
  seq,
  kind,
  label,
  point: { lat: 33.9 + seq / 100, lng: 35.56 },
  eta_at: T(eta),
  promised_at: null,
  status: 'pending',
});
const person = (first: string, last: string, verified: boolean) => ({
  id: '5b000000-0000-4000-8000-000000000003',
  first_name: first,
  last_name: last,
  verified,
});
const seat = (
  id: string,
  pickupSeq: number,
  here: string,
  absent: string,
  rider: ReturnType<typeof person> | null = null,
) => ({
  booking_id: id,
  status: 'confirmed',
  pickup_seq: pickupSeq,
  at_pickup_at: null,
  boarded_at: null,
  here_opens_at: T(here),
  absent_opens_at: T(absent),
  rider,
});

function page(over: Record<string, unknown> = {}) {
  return {
    relation: 'driver',
    id: TRIP,
    status: 'boarding',
    is_full: false,
    direction: 'to_campus',
    campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
    departure_at: T('07:25'),
    latest_arrival_at: T('08:30'),
    planned_arrival_at: T('08:20'),
    seats_total: 3,
    seats_left: 1,
    edit_seq: 1,
    route_version: 1,
    route_status: 'ready',
    notes: null,
    route: '_p~iF~ps|U_ulLnnqC',
    driver: {
      id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
      first_name: 'Maya',
      last_name: 'Khoury',
      verified: true,
    },
    stops: [
      stop(0, 'origin', 'Kaslik', '07:25'),
      stop(1, 'pickup', 'Jdeideh bridge', '07:46'),
      stop(2, 'pickup', 'Antelias church', '07:58'),
      stop(3, 'destination', 'CST Mar Roukoz', '08:20'),
    ],
    co_riders: [],
    pending_requests_count: 0,
    boarding_at: T('07:10'),
    started_at: null,
    arrived_at: null,
    driver_started_at: over.started_at ?? null,
    seats: [
      seat(BOOKING, 1, '07:31', '07:51', person('Jad', 'Tannous', true)),
      seat(OTHER, 2, '07:43', '08:03'),
    ],
    ...over,
  };
}

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, status: number, detail: object = {}): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: JSON.stringify(detail) },
  status,
});
const calls = (name: string) => mockCalls.filter((c) => c.name === name);

let current = page();
function serve(answers: Record<string, () => Answer> = {}) {
  mockRespond = (call) => Promise.resolve((answers[call.name] ?? (() => ok(current)))());
}

beforeEach(() => {
  mockCalls.length = 0;
  mockTopicChanged = undefined;
  mockTopicTrip.mockClear();
  mockPush.mockClear();
  mockBack.mockClear();
  mockKeys = 0;
  mockBegin.mockReset().mockResolvedValue({ kind: 'sharing' });
  mockEnd.mockReset().mockResolvedValue(undefined);
  mockSharingTrip = undefined;
  mockStop = undefined;
  mockNow = new Date('2026-12-18T07:00:00+02:00');
  mockHoldDismiss = false;
  mockFinishDismiss = undefined;
  mockContestWindow = 1440;
  current = page();
  serve();
});

describe('TripDayRoute', () => {
  it("shows the next stop only, with « I'm here » closed and « Absent · 07:51 » greyed", async () => {
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Next stop · 07:46')).toBeOnTheScreen();
    expect(screen.getByText('Jdeideh bridge')).toBeOnTheScreen();
    // The passenger the buttons act on: the full name, and the mark said once, in the name (S0-35).
    expect(screen.getByLabelText('Jad Tannous, Verified')).toBeOnTheScreen();
    expect(screen.getByText('Jad Tannous')).toBeOnTheScreen();
    // The passenger's number, the one of their stop on the map (S0-113: "the numbered passenger").
    expect(screen.getByLabelText('Stop 1')).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: "I'm here" })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Absent · 07:51' })).toBeDisabled();
  });

  it('shows the name with no mark and no gap when the server gives no rider', async () => {
    current = page({
      seats: [seat(BOOKING, 1, '07:31', '07:51'), seat(OTHER, 2, '07:43', '08:03')],
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Jdeideh bridge')).toBeOnTheScreen();
    expect(screen.queryByText('Jad Tannous')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText(/Verified/)).not.toBeOnTheScreen();
  });

  it("« I'm here » opens from the server's instant and sends one fresh event id per tap", async () => {
    mockNow = new Date('2026-12-18T07:32:00+02:00');
    serve({
      signal_at_pickup: () =>
        ok({ booking_id: BOOKING, status: 'confirmed', at_pickup_at: T('07:32') }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: "I'm here" }));
    await waitFor(() => expect(calls('signal_at_pickup')).toHaveLength(1));
    expect(calls('signal_at_pickup')[0]?.args).toEqual({
      p_booking_id: BOOKING,
      p_client_event_id: '00000001-0000-4000-8000-000000000000',
    });
    // The trip is read again after the tap.
    await waitFor(() => expect(calls('get_trip')).toHaveLength(2));
  });

  it('numbers the drop-offs on the map of a trip from the campus', async () => {
    const at = (seq: number, kind: string, label: string) => stop(seq, kind, label, '07:46');
    current = page({
      direction: 'from_campus',
      latest_arrival_at: null,
      stops: [
        at(0, 'origin', 'CST'),
        at(1, 'dropoff', 'Jdeideh'),
        at(2, 'dropoff', 'Antelias'),
        at(3, 'destination', 'Kaslik'),
      ],
    });
    serve();
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('route-map');
    expect(mockMapStops).toHaveBeenLastCalledWith(2);
  });

  it('names the times on the map: each stop, and the campus by the promise (07 §5.3)', async () => {
    current = page({
      seats: [
        seat(
          'b1000000-0000-4000-8000-000000000001',
          1,
          '07:36',
          '07:51',
          person('Jad', 'Tannous', true),
        ),
      ],
    });
    serve();
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('route-map');
    const texts = mockMapChips.mock.lastCall?.[0] ?? [];
    expect(texts.length).toBeGreaterThanOrEqual(2);
    expect(texts.at(-1)).toMatch(/^CST by \d\d:\d\d$/);
    // After acceptance the driver reads who is at each pickup (07 §5.3, S0-34); a stop with no rider, its time.
    expect(texts.slice(0, -1)).toEqual([
      expect.stringMatching(/^Jad T\. · \d\d:\d\d$/),
      expect.stringMatching(/^\d\d:\d\d$/),
    ]);
  });

  it('a started trip offers Navigate, which opens M37, and Arrived from the departure time', async () => {
    mockNow = new Date('2026-12-18T07:30:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:25') });
    serve({
      report_arrival: () =>
        ok({
          completed_booking_ids: [],
          disputed_booking_ids: [],
          trip_status: 'arrived',
          late_status: null,
        }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Navigate' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/trip/[tripId]/navigate',
      params: { tripId: TRIP },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Arrived' }));
    await waitFor(() => expect(calls('report_arrival')).toHaveLength(1));
    expect(calls('report_arrival')[0]?.args).toMatchObject({
      p_trip_id: TRIP,
      p_booking_ids: null,
      p_source: 'driver_tap',
      p_client_event_id: '00000001-0000-4000-8000-000000000000',
    });
  });

  it('an early Arrived asks first, then records it with the confirmation', async () => {
    mockNow = new Date('2026-12-18T07:30:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:25') });
    let early = true;
    serve({
      report_arrival: () => {
        if (early) {
          early = false;
          return raised('confirm_early_required', 409);
        }
        return ok({
          completed_booking_ids: [],
          disputed_booking_ids: [],
          trip_status: 'arrived',
          late_status: null,
        });
      },
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Arrived' }));
    await fireEvent.press(
      await screen.findByRole('button', {
        name: /This is earlier than the trip could arrive/,
      }),
    );
    await waitFor(() => expect(calls('report_arrival')).toHaveLength(2));
    expect(calls('report_arrival')[1]?.args).toMatchObject({ p_confirm_early: true });
  });

  it('« Absent » says the contest window of the settings, 3 minutes in the demo, and no length when unread', async () => {
    mockNow = new Date('2026-12-18T07:52:00+02:00');
    mockContestWindow = 3;
    const first = await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Absent' }));
    expect(await screen.findByText('Jad Tannous can contest within 3 min.')).toBeOnTheScreen();
    await first.unmount();
    mockContestWindow = null;
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Absent' }));
    expect(await screen.findByText('Jad Tannous can contest it.')).toBeOnTheScreen();
  });

  it('« Absent » asks first and sends mark_absent only on « Mark absent »', async () => {
    mockNow = new Date('2026-12-18T07:52:00+02:00');
    serve({
      mark_absent: () => ok({ booking_id: BOOKING, status: 'no_show', outcome: 'no_show' }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Absent' }));
    expect(
      await screen.findByRole('header', { name: 'Mark Jad Tannous as absent?' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Jad Tannous can contest within 24 h.')).toBeOnTheScreen();
    expect(calls('mark_absent')).toHaveLength(0);
    // behind the sheet the day is hidden from the screen reader
    expect(screen.queryByRole('button', { name: "I'm here" })).toBeNull();
    expect(
      screen.getByRole('button', { name: "I'm here", includeHiddenElements: true }),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark absent' }));
    await waitFor(() => expect(calls('mark_absent')).toHaveLength(1));
    expect(calls('mark_absent')[0]?.args).toMatchObject({ p_booking_id: BOOKING });
    await waitFor(() =>
      expect(screen.queryByRole('header', { name: 'Mark Jad Tannous as absent?' })).toBeNull(),
    );
  });

  it('the absent sheet keeps its words, and sends once, while it slides away', async () => {
    mockNow = new Date('2026-12-18T07:52:00+02:00');
    mockHoldDismiss = true;
    serve({
      mark_absent: () => ok({ booking_id: BOOKING, status: 'no_show', outcome: 'no_show' }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Absent' }));
    const confirm = await screen.findByRole('button', { name: 'Mark absent' });
    await fireEvent.press(confirm);
    // closing: the sheet is still drawn, with the passenger's name (not "this passenger")
    expect(screen.getByRole('header', { name: 'Mark Jad Tannous as absent?' })).toBeOnTheScreen();
    expect(screen.queryByText('Mark this passenger as absent?')).toBeNull();
    await fireEvent.press(confirm);
    await waitFor(() => expect(calls('mark_absent')).toHaveLength(1));
    await act(() => {
      mockFinishDismiss?.();
    });
    await waitFor(() =>
      expect(screen.queryByRole('header', { name: 'Mark Jad Tannous as absent?' })).toBeNull(),
    );
    expect(calls('mark_absent')).toHaveLength(1);
  });

  it('Cancel on the absent sheet records nothing', async () => {
    mockNow = new Date('2026-12-18T07:52:00+02:00');
    serve({
      mark_absent: () => ok({ booking_id: BOOKING, status: 'no_show', outcome: 'no_show' }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Absent' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByRole('header', { name: 'Mark Jad Tannous as absent?' })).toBeNull(),
    );
    expect(calls('mark_absent')).toHaveLength(0);
    expect(screen.getByRole('button', { name: "I'm here" })).toBeOnTheScreen();
  });

  it("shows the server's too_early on « I'm here » with the time it opens", async () => {
    mockNow = new Date('2026-12-18T07:32:00+02:00');
    serve({ signal_at_pickup: () => raised('too_early', 409, { opens_at: T('07:31') }) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: "I'm here" }));
    expect(await screen.findByText('This opens at 07:31.')).toBeOnTheScreen();
  });
});

describe('TripDayRoute: live refresh', () => {
  it("joins the trip's topic and reads the trip again when it says the trip changed", async () => {
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Next stop · 07:46');
    expect(mockTopicTrip).toHaveBeenCalledWith(TRIP);
    expect(calls('get_trip')).toHaveLength(1);
    current = page({ pending_requests_count: 0, seats_left: 0, is_full: true });
    await act(() => mockTopicChanged?.());
    await waitFor(() => expect(calls('get_trip')).toHaveLength(2));
  });
});

describe('TripDayRoute: the sheet and the bar', () => {
  it('half shows the other stops as plain rows, then the campus with its arrival and promise', async () => {
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Show more' }));
    expect(screen.getByText('Antelias church')).toBeOnTheScreen();
    expect(screen.getByText('CST Mar Roukoz · about 08:20, promise 08:30')).toBeOnTheScreen();
  });

  it("says where the driver's arrival times come from (05 M36)", async () => {
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Next stop · 07:46');
    expect(screen.getByText('Estimate without live traffic')).toBeOnTheScreen();
  });

  it('keeps the ActionBar reachable at every sheet height', async () => {
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Next stop · 07:46');
    for (let height = 0; height < 3; height += 1) {
      expect(screen.getByRole('button', { name: 'Start trip' })).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: /^Show (more|less)$/ }));
    }
  });

  it("Start trip sends start_trip; the server's too_early is shown with its opens_at", async () => {
    serve({ start_trip: () => raised('too_early', 409, { opens_at: T('07:10') }) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Start trip' }));
    expect(await screen.findByText('This opens at 07:10.')).toBeOnTheScreen();
    expect(calls('start_trip')[0]?.args).toEqual({ p_trip_id: TRIP });
  });

  it('Start trip begins live sharing for the trip once start_trip worked, and says when it did not start', async () => {
    mockBegin.mockResolvedValue({ kind: 'not_shared', reason: 'permission_denied' });
    serve({
      start_trip: () => ok({ trip_id: TRIP, status: 'in_progress', started_at: T('07:25') }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Start trip' }));
    await waitFor(() => expect(mockBegin).toHaveBeenCalledWith(TRIP));
    expect(
      await screen.findByText(
        "Location access wasn't allowed, so your position isn't shared with your passengers.",
      ),
    ).toBeOnTheScreen();
  });

  describe('the consent asked again at Start trip (04 §5.1, 05 M38)', () => {
    const started = () => ok({ trip_id: TRIP, status: 'in_progress', started_at: T('07:25') });
    const needConsent = () => {
      mockBegin
        .mockReset()
        .mockResolvedValueOnce({ kind: 'not_shared', reason: 'consent_required' })
        .mockResolvedValue({ kind: 'sharing' });
      serve({
        start_trip: started,
        record_consent: () => ok({ purpose: 'live_location', action: 'grant', recorded: true }),
      });
    };

    it('shows the live-location notice after Start trip; Share my location records it and shares', async () => {
      needConsent();
      await renderWithI18n(<TripDayRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Start trip' }));
      expect(await screen.findByText(NOTICE.bodyMd)).toBeOnTheScreen();
      expect(screen.queryByText(/consent is needed/)).not.toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Share my location' }));
      await waitFor(() => expect(mockBegin).toHaveBeenCalledTimes(2));
      expect(calls('record_consent')[0]?.args).toEqual({
        p_purpose: 'live_location',
        p_text_version: 'live_location@v2',
        p_action: 'grant',
      });
      await waitFor(() => expect(screen.queryByText(NOTICE.bodyMd)).not.toBeOnTheScreen());
    });

    it('Not now closes the sheet, records nothing and says the trip runs without sharing', async () => {
      needConsent();
      await renderWithI18n(<TripDayRoute />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Start trip' }));
      await screen.findByText(NOTICE.bodyMd);
      await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
      expect(
        await screen.findByText(
          'Your live-location consent is needed to share your position. Your trip still runs.',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByText(NOTICE.bodyMd)).not.toBeOnTheScreen();
      expect(calls('record_consent')).toHaveLength(0);
      expect(mockBegin).toHaveBeenCalledTimes(1);
    });
  });

  it('a trip the clock started still offers Start trip, with Navigate and Arrived, and shares after it', async () => {
    mockNow = new Date('2026-12-18T07:26:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:25'), driver_started_at: null });
    serve({
      start_trip: () => {
        current = page({ status: 'in_progress', started_at: T('07:25') });
        return ok({ trip_id: TRIP, status: 'in_progress', started_at: T('07:25') });
      },
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Navigate' }));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Arrived' })).toBeEnabled();
    // Sharing is refused until the tap (live sessions, 04 §5.1), so it is not offered yet.
    expect(screen.queryByText("You're not sharing your position")).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Start trip' }));
    await waitFor(() => expect(mockBegin).toHaveBeenCalledTimes(1));
    expect(calls('start_trip')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Start trip' })).toBeNull());
  });

  it('counts the 2 h sharing limit from the driver tap, not from when the clock started the trip', async () => {
    mockNow = new Date('2026-12-18T09:26:00+02:00');
    current = page({
      status: 'in_progress',
      started_at: T('07:25'),
      driver_started_at: T('09:20'),
      latest_arrival_at: T('10:30'),
    });
    serve();
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText("You're not sharing your position")).toBeOnTheScreen();
  });

  it('offers no sharing once arrival + 30 min has passed, the server refusing it then', async () => {
    mockNow = new Date('2026-12-18T09:01:00+02:00');
    current = page({
      status: 'in_progress',
      started_at: T('07:25'),
      driver_started_at: T('07:27'),
      latest_arrival_at: T('08:30'),
    });
    serve();
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('button', { name: 'Navigate' })).toBeOnTheScreen();
    expect(screen.queryByText("You're not sharing your position")).toBeNull();
  });

  it('Start trip cannot be tapped with no live seat', async () => {
    current = page({ seats: [] });
    serve();
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('button', { name: 'Start trip' })).toBeDisabled();
  });

  it('Arrived is greyed before the departure time', async () => {
    mockNow = new Date('2026-12-18T07:20:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:15') });
    serve();
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('button', { name: 'Arrived' })).toBeDisabled();
  });

  it('a finished trip has nothing left to do but close', async () => {
    current = page({ status: 'completed' });
    serve();
    await renderWithI18n(<TripDayRoute />);
    // the wrap-up sheet is up first (M40): Done, then the day's only button
    await fireEvent.press(await screen.findByRole('button', { name: 'Done' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
    expect(mockBack).toHaveBeenCalled();
  });

  it('opens the wrap-up on an interrupted trip on which a seat completed (TR-7)', async () => {
    current = page({
      status: 'cancelled',
      seats: [{ ...seat(BOOKING, 1, '07:31', '07:51'), status: 'completed' }],
    });
    serve({
      get_trip_wrap_up: () =>
        ok({ trip_id: TRIP, trip_status: 'cancelled', arrived_at: null, bookings: [] }),
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('header', { name: 'Trip finished' })).toBeOnTheScreen();
  });

  it.each(['arrived', 'completed', 'cancelled'])(
    'stops live sharing for the trip once it is over (%s)',
    async (status) => {
      current = page({ status });
      serve();
      await renderWithI18n(<TripDayRoute />);
      // behind the wrap-up sheet the day is hidden from the screen reader (M40)
      await screen.findByRole('button', { name: 'Close', includeHiddenElements: true });
      expect(mockEnd).toHaveBeenCalledWith(TRIP);
    },
  );

  it('leaves live sharing alone while the trip runs', async () => {
    mockNow = new Date('2026-12-18T07:20:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:15') });
    serve();
    await renderWithI18n(<TripDayRoute />);
    await screen.findByRole('button', { name: 'Arrived' });
    expect(mockEnd).not.toHaveBeenCalled();
  });

  it('the back button leaves the screen', async () => {
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Back' }));
    expect(mockBack).toHaveBeenCalled();
  });
});

describe('TripDayRoute: sharing again in a started trip (04 §6.4, §5.1)', () => {
  const SHARE = "You're not sharing your position, Tap to share it with your passengers";
  const running = () => {
    mockNow = new Date('2026-12-18T07:30:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:25') });
  };

  it('a started trip with no sharing offers it, and the tap shares without starting the trip again', async () => {
    running();
    serve({ list_my_consents: () => ok([]) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: SHARE }));
    await waitFor(() => expect(mockBegin).toHaveBeenCalledWith(TRIP));
    expect(calls('start_trip')).toHaveLength(0);
    expect(mockBegin).toHaveBeenCalledTimes(1);
  });

  it('the consent asked again opens its sheet first; Share my location records it and shares', async () => {
    running();
    serve({
      list_my_consents: () =>
        ok([
          {
            purpose: 'live_location',
            state: 'withdrawn',
            version: 'live_location@v1',
            at: '2026-10-12T09:00:00+03:00',
            current_version: 'live_location@v2',
            up_to_date: false,
          },
        ]),
      record_consent: () => ok({ purpose: 'live_location', action: 'grant', recorded: true }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: SHARE }));
    expect(await screen.findByText(NOTICE.bodyMd)).toBeOnTheScreen();
    expect(mockBegin).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Share my location' }));
    await waitFor(() => expect(mockBegin).toHaveBeenCalledTimes(1));
    expect(calls('record_consent')).toHaveLength(1);
  });

  it('a screen opened after sharing stopped by itself says so, with the offer to share again', async () => {
    running();
    mockStop = 'ended';
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Sharing stopped. Your trip still runs.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: SHARE })).toBeOnTheScreen();
  });

  it('the time limit used up, or a trip 2 hours old, gets no second window', async () => {
    running();
    mockStop = 'expired';
    await renderWithI18n(<TripDayRoute />);
    expect(
      await screen.findByText('Sharing ended (time limit). Your trip still runs.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: SHARE })).not.toBeOnTheScreen();
  });

  it('offers nothing once the trip is 2 hours old, as no restart can give a second window', async () => {
    mockNow = new Date('2026-12-18T09:26:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:25') });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByRole('button', { name: 'Arrived' });
    expect(screen.queryByRole('button', { name: SHARE })).not.toBeOnTheScreen();
  });
});

describe('TripDayRoute: other states', () => {
  it('sends a requester (no seat yet) to the trip page', async () => {
    serve({
      get_trip: () =>
        ok({
          relation: 'requester',
          id: TRIP,
          status: 'scheduled',
          is_full: false,
          direction: 'to_campus',
          campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
          departure_at: T('07:20'),
          latest_arrival_at: T('07:55'),
          seats_left: 2,
          edit_seq: 0,
          route_version: 1,
          notes: null,
          route: null,
          driver: {
            id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
            first_name: 'Maya',
            last_name: 'Khoury',
            verified: true,
          },
          ends: [
            { kind: 'origin', label: 'Jounieh, Kaslik', point: { lat: 33.98, lng: 35.62 } },
            { kind: 'destination', label: 'CST Mar Roukoz', point: { lat: 33.87, lng: 35.56 } },
          ],
          stops: [],
          my_request: {
            id: BOOKING,
            status: 'pending',
            pickup_label: 'Dbayeh, highway exit',
            pickup: { lat: 33.94, lng: 35.59 },
            note: null,
            expires_at: T('07:05'),
          },
          est_pickup_eta_at: T('07:31'),
        }),
    });
    await renderWithI18n(<TripDayRoute />);
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/trip/${TRIP}`));
  });

  it('a trip no read knows goes to the trip page too', async () => {
    serve({ get_trip: () => raised('not_found', 404, { field: 'trip_id' }) });
    await renderWithI18n(<TripDayRoute />);
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/trip/${TRIP}`));
  });

  it('a failed read shows Try again, which reads again', async () => {
    serve({
      get_trip: () => ({
        data: null,
        error: { message: 'TypeError: Network request failed' },
        status: 0,
      }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    await act(async () => {
      await Promise.resolve();
    });
    await waitFor(() => expect(calls('get_trip').length).toBeGreaterThanOrEqual(2));
  });
});

describe('TripDayRoute: boarding by code (03 BK-5; DS-07)', () => {
  const FIELD = 'Pickup code';
  const at0732 = () => {
    mockNow = new Date('2026-12-18T07:32:00+02:00');
  };
  const codeAnswer = (matched: boolean, triesLeft: number) =>
    ok({
      booking_id: BOOKING,
      status: matched ? 'boarded' : 'confirmed',
      matched,
      tries_left: triesLeft,
      pickup_code_at: matched ? T('07:33') : null,
      boarded_at: matched ? T('07:33') : null,
    });

  it("offers the code field with « I'm here », not before the server's opening instant", async () => {
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Next stop · 07:46')).toBeOnTheScreen();
    expect(screen.queryByLabelText(FIELD)).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Board by code' })).not.toBeOnTheScreen();
  });

  it('keeps the button closed until four digits are typed, and drops what is not a digit', async () => {
    at0732();
    await renderWithI18n(<TripDayRoute />);
    const field = await screen.findByLabelText(FIELD);
    const board = screen.getByRole('button', { name: 'Board by code' });
    expect(board).toBeDisabled();
    await fireEvent.changeText(field, '42a7');
    expect(screen.getByLabelText(FIELD)).toHaveProp('value', '427');
    expect(screen.getByRole('button', { name: 'Board by code' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText(FIELD), '4271');
    expect(screen.getByRole('button', { name: 'Board by code' })).toBeEnabled();
  });

  it('sends the four digits with one fresh event id, and reads the trip again on a match', async () => {
    at0732();
    serve({ submit_pickup_code: () => codeAnswer(true, 5) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.changeText(await screen.findByLabelText(FIELD), '4271');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    await waitFor(() => expect(calls('submit_pickup_code')).toHaveLength(1));
    expect(calls('submit_pickup_code')[0]?.args).toEqual({
      p_booking_id: BOOKING,
      p_code: '4271',
      p_client_event_id: '00000001-0000-4000-8000-000000000000',
    });
    await waitFor(() => expect(calls('get_trip')).toHaveLength(2));
  });

  it('says how many tries are left on a wrong code, empties the field and reads nothing again', async () => {
    at0732();
    serve({ submit_pickup_code: () => codeAnswer(false, 3) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.changeText(await screen.findByLabelText(FIELD), '1111');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    expect(await screen.findByText("That code doesn't match. 3 tries left.")).toBeOnTheScreen();
    expect(screen.getByLabelText(FIELD)).toHaveProp('value', '');
    expect(calls('get_trip')).toHaveLength(1);
    // the next guess is a new tap: a new event id (a repeated one would cost the same try)
    await fireEvent.changeText(screen.getByLabelText(FIELD), '2222');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    await waitFor(() => expect(calls('submit_pickup_code')).toHaveLength(2));
    expect(calls('submit_pickup_code')[1]?.args['p_client_event_id']).toBe(
      '00000002-0000-4000-8000-000000000000',
    );
  });

  it('says "1 try left" in the singular', async () => {
    at0732();
    serve({ submit_pickup_code: () => codeAnswer(false, 1) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.changeText(await screen.findByLabelText(FIELD), '1111');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    expect(await screen.findByText("That code doesn't match. 1 try left.")).toBeOnTheScreen();
  });

  it('after the fifth wrong code only « Picked up without code » and « Absent » are left', async () => {
    at0732();
    serve({
      submit_pickup_code: () => codeAnswer(false, 0),
      mark_boarded: () => ok({ booking_id: BOOKING, status: 'boarded', boarded_at: T('07:36') }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.changeText(await screen.findByLabelText(FIELD), '1111');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    expect(
      await screen.findByText(
        'The code is locked. Pick the passenger up without it, or mark them absent.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText(FIELD)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Picked up without code' }));
    await waitFor(() => expect(calls('mark_boarded')).toHaveLength(1));
    expect(calls('mark_boarded')[0]?.args).toEqual({
      p_booking_id: BOOKING,
      p_client_event_id: '00000002-0000-4000-8000-000000000000',
    });
    await waitFor(() => expect(calls('get_trip')).toHaveLength(2));
  });

  it('a code the server already closed (invalid_state, locked) shows the same locked state', async () => {
    at0732();
    serve({ submit_pickup_code: () => raised('invalid_state', 409, { state: 'locked' }) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.changeText(await screen.findByLabelText(FIELD), '1111');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    expect(await screen.findByRole('button', { name: 'Picked up without code' })).toBeOnTheScreen();
  });

  it("empties the field when the next passenger's turn comes, so one passenger's digits are never sent for another", async () => {
    at0732();
    current = page({
      seats: [seat(BOOKING, 1, '07:31', '07:51'), seat(OTHER, 2, '07:31', '07:57')],
    });
    serve({ submit_pickup_code: () => codeAnswer(true, 5) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.changeText(await screen.findByLabelText(FIELD), '4271');
    // the page the trip is read as after the match: the first seat is on board
    current = page({
      seats: [
        { ...seat(BOOKING, 1, '07:31', '07:51'), status: 'boarded', boarded_at: T('07:33') },
        seat(OTHER, 2, '07:31', '07:57'),
      ],
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    await waitFor(() => expect(calls('get_trip')).toHaveLength(2));
    await waitFor(() => expect(screen.getByLabelText(FIELD)).toHaveProp('value', ''));
    expect(screen.getByRole('button', { name: 'Board by code' })).toBeDisabled();
  });

  it('keeps the code field for a seat the passenger marked on board, and « Not now » moves on to the next stop', async () => {
    at0732();
    current = page({
      seats: [
        {
          ...seat(BOOKING, 1, '07:31', '07:51', person('Jad', 'Tannous', true)),
          status: 'boarded',
          boarded_at: T('07:31'),
          code_state: 'open',
        },
        seat(OTHER, 2, '07:43', '08:03'),
      ],
    });
    serve({ submit_pickup_code: () => codeAnswer(true, 5) });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Jdeideh bridge')).toBeOnTheScreen();
    expect(screen.getByLabelText('Jad Tannous, Verified')).toBeOnTheScreen();
    // The passenger is in the car: no « I'm here » and no « Absent », only the code and « Not now ».
    expect(screen.queryByRole('button', { name: "I'm here" })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Absent/ })).not.toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(FIELD), '4271');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    await waitFor(() => expect(calls('submit_pickup_code')).toHaveLength(1));
    expect(calls('submit_pickup_code')[0]?.args['p_booking_id']).toBe(BOOKING);
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(await screen.findByText('Antelias church')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Not now' })).not.toBeOnTheScreen();
  });

  it("drops the old passenger's wrong-code notice when « Not now » moves the peek on", async () => {
    at0732();
    current = page({
      seats: [
        { ...seat(BOOKING, 1, '07:31', '07:51'), status: 'boarded', code_state: 'open' },
        seat(OTHER, 2, '07:43', '08:03'),
      ],
    });
    serve({ submit_pickup_code: () => codeAnswer(false, 3) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.changeText(await screen.findByLabelText(FIELD), '4271');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    expect(await screen.findByText("That code doesn't match. 3 tries left.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(await screen.findByText('Antelias church')).toBeOnTheScreen();
    expect(screen.queryByText(/That code doesn't match/)).not.toBeOnTheScreen();
  });

  it('the fifth wrong code on a seat the passenger boarded frees the peek for the next stop, with no notice left', async () => {
    at0732();
    current = page({
      seats: [
        { ...seat(BOOKING, 1, '07:31', '07:51'), status: 'boarded', code_state: 'open' },
        seat(OTHER, 2, '07:43', '08:03'),
      ],
    });
    serve({ submit_pickup_code: () => codeAnswer(false, 0) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.changeText(await screen.findByLabelText(FIELD), '4271');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    expect(await screen.findByText('Antelias church')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Picked up without code' })).not.toBeOnTheScreen();
    expect(screen.queryByText(/The code is locked/)).not.toBeOnTheScreen();
  });

  it('remembers every seat whose code closed: an earlier one does not come back when a later one closes', async () => {
    at0732();
    current = page({
      seats: [
        { ...seat(BOOKING, 1, '07:31', '07:51'), status: 'boarded', code_state: 'open' },
        seat(OTHER, 2, '07:31', '08:03'),
      ],
    });
    let sent = 0;
    serve({
      submit_pickup_code: () => {
        sent += 1;
        const answer = codeAnswer(false, 0);
        return answer.data === null
          ? answer
          : ok({ ...answer.data, booking_id: sent === 1 ? BOOKING : OTHER });
      },
    });
    await renderWithI18n(<TripDayRoute />);
    // the first seat closes (fifth wrong code): the peek moves to the waiting seat
    await fireEvent.changeText(await screen.findByLabelText(FIELD), '4271');
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    await waitFor(() => expect(calls('submit_pickup_code')).toHaveLength(1));
    await waitFor(() => expect(screen.getByLabelText(FIELD)).toHaveProp('value', ''));
    expect(screen.getByText('Antelias church')).toBeOnTheScreen();
    // the second closes too: it shows « Picked up without code », and the first is not back
    await fireEvent.changeText(screen.getByLabelText(FIELD), '4272');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Board by code' })).toBeEnabled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Board by code' }));
    await waitFor(() => expect(calls('submit_pickup_code')).toHaveLength(2));
    expect(await screen.findByRole('button', { name: 'Picked up without code' })).toBeOnTheScreen();
    expect(screen.getByText('Antelias church')).toBeOnTheScreen();
    expect(screen.queryByText('Jdeideh bridge')).not.toBeOnTheScreen();
  });

  it('a seat the passenger boarded whose code is used or locked leaves the peek', async () => {
    at0732();
    for (const code_state of ['used', 'locked']) {
      current = page({
        seats: [
          { ...seat(BOOKING, 1, '07:31', '07:51'), status: 'boarded', code_state },
          seat(OTHER, 2, '07:43', '08:03'),
        ],
      });
      const view = await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText('Antelias church')).toBeOnTheScreen();
      expect(screen.queryByLabelText(FIELD)).not.toBeOnTheScreen();
      await view.unmount();
    }
  });

  it('shows « Picked up without code » at once when the server already closed the code (after a restart)', async () => {
    at0732();
    current = page({
      seats: [
        { ...seat(BOOKING, 1, '07:31', '07:51'), code_state: 'locked' },
        seat(OTHER, 2, '07:43', '08:03'),
      ],
    });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('button', { name: 'Picked up without code' })).toBeOnTheScreen();
    expect(screen.queryByLabelText(FIELD)).not.toBeOnTheScreen();
  });

  it('shows no code field for a seat the driver has no business with (nobody waiting)', async () => {
    at0732();
    current = page({ seats: [] });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Next stop · 07:46');
    expect(screen.queryByLabelText(FIELD)).not.toBeOnTheScreen();
  });
});

describe('TripDayRoute: the wrap-up sheet (M40, S0-116)', () => {
  const SEAT = {
    booking_id: BOOKING,
    status: 'completed',
    arrival: { at: T('08:21'), source: 'driver_tap' },
    late: { minutes: 6, mark: true, contest_until: T('09:00') },
    no_show: null,
    rider: person('Jad', 'Tannous', true),
  };
  const wrapUp = (seats: unknown[] = [SEAT]) => ({
    trip_id: TRIP,
    trip_status: 'arrived',
    arrived_at: T('08:21'),
    bookings: seats,
  });
  const over = (status = 'arrived') => {
    mockNow = new Date('2026-12-18T08:25:00+02:00');
    current = page({ status, started_at: T('07:25'), arrived_at: T('08:21') });
  };

  it("opens over an arrived trip with the arrival time and each rider's result", async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp()) });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('Arrived at CST 08:21')).toBeOnTheScreen();
    expect(within(screen.getByTestId('wrapup')).getByText('Jad Tannous')).toBeOnTheScreen();
    expect(screen.getByText('6 min after your promise: a late-arrival mark')).toBeOnTheScreen();
    expect(calls('get_trip_wrap_up')).toHaveLength(1);
    expect(calls('get_trip_wrap_up')[0]?.args).toEqual({ p_trip_id: TRIP });
  });

  it('is not read, and not shown, while the trip has not arrived', async () => {
    mockNow = new Date('2026-12-18T07:30:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:25') });
    serve({ get_trip_wrap_up: () => ok(wrapUp()) });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByRole('button', { name: 'Arrived' });
    expect(calls('get_trip_wrap_up')).toHaveLength(0);
    expect(screen.queryByText(/^Arrived at/)).not.toBeOnTheScreen();
  });

  it('puts its sheet away while another page is over the day (a notice opens its own)', async () => {
    over('completed');
    serve({ get_trip_wrap_up: () => ok(wrapUp()) });
    mockFocused = false;
    await renderWithI18n(<TripDayRoute />);
    await waitFor(() => expect(calls('get_trip_wrap_up')).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    mockFocused = true;
  });

  it('Done closes the sheet and leaves the trip day on screen', async () => {
    over('completed');
    serve({ get_trip_wrap_up: () => ok(wrapUp()) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByTestId('wrapup')).not.toBeOnTheScreen());
    expect(mockBack).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeOnTheScreen();
  });

  it('shows the error with Try again when the read fails, and reads again on the tap', async () => {
    over();
    let tries = 0;
    serve({
      get_trip_wrap_up: () => {
        tries += 1;
        return tries === 1 ? raised('invalid_state', 409) : ok(wrapUp());
      },
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /Try again/ }));
    expect(await screen.findByTestId('wrapup.seat')).toBeOnTheScreen();
    expect(calls('get_trip_wrap_up')).toHaveLength(2);
  });

  it('reads again when the trip turns from arrived to completed', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp()) });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('wrapup.seat');
    current = page({ status: 'completed', started_at: T('07:25'), arrived_at: T('08:21') });
    await act(() => {
      mockTopicChanged?.();
    });
    await waitFor(() => expect(calls('get_trip_wrap_up')).toHaveLength(2));
  });

  it('says there are no riders to show when the trip had no seat', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp([])) });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByText('No passengers on this trip.')).toBeOnTheScreen();
  });

  it('does not open for a cancelled trip, and reads nothing', async () => {
    over('cancelled');
    serve({ get_trip_wrap_up: () => ok(wrapUp()) });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByRole('button', { name: 'Close' });
    expect(calls('get_trip_wrap_up')).toHaveLength(0);
    expect(screen.queryByTestId('wrapup')).not.toBeOnTheScreen();
  });

  it('hides the trip day from the screen reader while the sheet is open, and shows it after Done', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp()) });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('wrapup.seat');
    // the day behind the sheet (its Close button) is out of reach of TalkBack and VoiceOver
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('button', { name: 'Close' })).toBeOnTheScreen();
  });

  it('keeps the result on screen across arrived to completed, and a failed second read keeps it', async () => {
    over();
    let reads = 0;
    serve({
      get_trip_wrap_up: () => {
        reads += 1;
        return reads === 1 ? ok(wrapUp()) : raised('invalid_state', 409);
      },
    });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByTestId('wrapup.seat');
    current = page({ status: 'completed', started_at: T('07:25'), arrived_at: T('08:21') });
    await act(() => {
      mockTopicChanged?.();
    });
    await waitFor(() => expect(calls('get_trip_wrap_up')).toHaveLength(2));
    expect(screen.getByTestId('wrapup.seat')).toBeOnTheScreen();
    expect(screen.queryByTestId('wrapup.error')).not.toBeOnTheScreen();
  });

  it('stays closed after Done, and the day stays, when a re-read of the trip fails (05 M36 S-OFF)', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp()) });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Done' }));
    const failed = jest.fn(() => raised('internal', 500));
    serve({ get_trip: failed, get_trip_wrap_up: () => ok(wrapUp()) });
    await act(() => {
      mockTopicChanged?.();
    });
    await waitFor(() => expect(failed).toHaveBeenCalled());
    // the loaded day is not replaced by the full-page error: Close is still there, and no Try again
    expect(await screen.findByRole('button', { name: 'Close' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Try again/ })).not.toBeOnTheScreen();
    expect(screen.queryByTestId('wrapup')).not.toBeOnTheScreen();
  });
});

describe('TripDayRoute: contesting a no-show from the wrap-up (M41, S0-116)', () => {
  const MARKED = {
    booking_id: BOOKING,
    status: 'driver_no_show',
    arrival: null,
    late: null,
    no_show: { by: 'driver', at: T('07:52'), contest_until: T('23:00'), status: 'pending' },
    rider: person('Jad', 'Tannous', true),
  };
  const wrapUp = (seats: unknown[]) => ({
    trip_id: TRIP,
    trip_status: 'arrived',
    arrived_at: T('08:21'),
    bookings: seats,
  });
  const over = () => {
    mockNow = new Date('2026-12-18T08:25:00+02:00');
    current = page({ status: 'arrived', started_at: T('07:25'), arrived_at: T('08:21') });
  };
  const open = async () => {
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Contest the mark, Jad Tannous' }),
    );
    await screen.findByRole('header', { name: 'What happened at the pickup?' });
  };

  it('shows Contest the mark on a seat the passenger reported, with the window', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp([MARKED])) });
    await open();
    expect(screen.getByText('You can contest until Fri 18 Dec, 23:00')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'I came' })).toBeOnTheScreen();
  });

  it('sends open_contest with one key, then shows the seat as under review', async () => {
    over();
    let opened = false;
    serve({
      get_trip_wrap_up: () =>
        ok(
          wrapUp([
            opened
              ? {
                  ...MARKED,
                  status: 'disputed',
                  no_show: { ...MARKED.no_show, status: 'disputed' },
                }
              : MARKED,
          ]),
        ),
      open_contest: () => {
        opened = true;
        return ok({ dispute_id: OTHER, booking_id: BOOKING, status: 'disputed' });
      },
    });
    await open();
    await fireEvent.press(screen.getByRole('radio', { name: 'I came' }));
    await fireEvent.changeText(screen.getByLabelText('Anything to add (optional)'), ' I waited ');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Under review')).toBeOnTheScreen();
    expect(calls('open_contest')).toHaveLength(1);
    expect(calls('open_contest')[0]?.args).toEqual({
      p_booking_id: BOOKING,
      p_subject: 'driver_no_show',
      p_reason_code: 'i_was_there',
      p_note: 'I waited',
      p_client_request_id: '00000001-0000-4000-8000-000000000000',
    });
    await waitFor(() =>
      expect(
        screen.queryByRole('header', { name: 'What happened at the pickup?' }),
      ).not.toBeOnTheScreen(),
    );
    expect(
      screen.queryByRole('button', { name: 'Contest the mark, Jad Tannous' }),
    ).not.toBeOnTheScreen();
  });

  it('keeps the sheet open and says why when the server refuses (too late)', async () => {
    over();
    serve({
      get_trip_wrap_up: () => ok(wrapUp([MARKED])),
      open_contest: () => raised('too_late', 409, { closed_at: T('23:00') }),
    });
    await open();
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('The time to do this has passed.')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'What happened at the pickup?' })).toBeOnTheScreen();
  });

  it('shows no link once the window has closed, or on a mark the driver made', async () => {
    over();
    const closed = { ...MARKED, no_show: { ...MARKED.no_show, contest_until: T('08:00') } };
    const own = {
      ...MARKED,
      booking_id: OTHER,
      status: 'no_show',
      no_show: { ...MARKED.no_show, by: 'passenger' },
    };
    serve({ get_trip_wrap_up: () => ok(wrapUp([closed, own])) });
    await renderWithI18n(<TripDayRoute />);
    await screen.findAllByTestId('wrapup.seat');
    expect(
      screen.queryByRole('button', { name: 'Contest the mark, Jad Tannous' }),
    ).not.toBeOnTheScreen();
  });

  it('shows the seat under review at once when the read after a sent contest fails', async () => {
    over();
    let opened = false;
    serve({
      get_trip_wrap_up: () => (opened ? raised('internal', 500) : ok(wrapUp([MARKED]))),
      open_contest: () => {
        opened = true;
        return ok({ dispute_id: OTHER, booking_id: BOOKING, status: 'disputed' });
      },
    });
    await open();
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Under review')).toBeOnTheScreen();
    expect(
      screen.queryByRole('button', { name: 'Contest the mark, Jad Tannous' }),
    ).not.toBeOnTheScreen();
    expect(calls('get_trip_wrap_up')).toHaveLength(2);
  });

  it('reads the result again when the server says the mark is no longer open to contest', async () => {
    over();
    serve({
      get_trip_wrap_up: () => ok(wrapUp([MARKED])),
      open_contest: () => raised('invalid_state', 409, { state: 'disputed' }),
    });
    await open();
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(
      await screen.findByText("This can't be done any more. Refresh and try again."),
    ).toBeOnTheScreen();
    await waitFor(() => expect(calls('get_trip_wrap_up')).toHaveLength(2));
  });

  it('shows the contest in the wrap-up sheet itself, and Close goes back to the result', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp([MARKED])) });
    await open();
    expect(screen.queryByTestId('wrapup')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByTestId('wrapup.seat')).toBeOnTheScreen();
    expect(
      screen.queryByRole('header', { name: 'What happened at the pickup?' }),
    ).not.toBeOnTheScreen();
  });

  it('reads the result again on too_late as well', async () => {
    over();
    serve({
      get_trip_wrap_up: () => ok(wrapUp([MARKED])),
      open_contest: () => raised('too_late', 409, { closed_at: T('23:00') }),
    });
    await open();
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('The time to do this has passed.');
    await waitFor(() => expect(calls('get_trip_wrap_up')).toHaveLength(2));
  });

  it('keeps the contest sheet and what was typed when the clock passes the window mid-way', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp([MARKED])) });
    await open();
    await fireEvent.changeText(screen.getByLabelText('Anything to add (optional)'), 'I waited');
    mockNow = new Date('2026-12-18T23:01:00+02:00');
    await act(() => {
      mockTopicChanged?.();
    });
    expect(screen.getByRole('header', { name: 'What happened at the pickup?' })).toBeOnTheScreen();
    expect(screen.getByDisplayValue('I waited')).toBeOnTheScreen();
  });

  it('bounds the contest sheet by the page under the ribbon (05 §4.7)', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp([MARKED])) });
    const height = async () => {
      await open();
      const style = screen.getByTestId('contest.sheet').props.style as { maxHeight: number };
      await screen.unmount();
      return style.maxHeight;
    };
    const without = await height();
    const offset = jest.spyOn(ribbon, 'useTopOffset').mockReturnValue(72);
    const under = await height();
    offset.mockRestore();
    expect(under).toBe(without - 72);
  });

  /** Android's Back, answered as the phone does: the newest listener first. */
  const listenToBack = () => {
    const handlers: ((event: {
      type: 'hardwareBackPress';
      timeStamp: number;
    }) => boolean | null | undefined)[] = [];
    const add = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_event, handler) => {
        handlers.push(handler);
        return {
          remove: () => {
            handlers.splice(handlers.indexOf(handler), 1);
          },
        };
      });
    const back = async () => {
      let handled: boolean | null | undefined;
      await act(() => {
        handled = handlers[handlers.length - 1]?.({ type: 'hardwareBackPress', timeStamp: 0 });
      });
      return handled;
    };
    return { back, add };
  };

  it('leaves the contest for the result on the back button, then the result as Done does, and bounds its height', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp([MARKED])) });
    const { back, add } = listenToBack();
    try {
      await open();
      const style = screen.getByTestId('contest.sheet').props.style as { maxHeight?: number };
      expect(style.maxHeight).toBeGreaterThan(0);
      expect(style.maxHeight).toBeLessThan(Dimensions.get('window').height);
      expect(await back()).toBe(true);
      expect(await screen.findByTestId('wrapup.seat')).toBeOnTheScreen();
      // back again, on the result, does what Done does: the sheet goes and the trip day stays
      expect(await back()).toBe(true);
      await waitFor(() => expect(screen.queryByTestId('wrapup.seat')).toBeNull());
      expect(screen.getByTestId('tripday.sheet')).toBeOnTheScreen();
    } finally {
      add.mockRestore();
    }
  });

  it('leaves the contest on the back button also after another page was over the day', async () => {
    over();
    serve({ get_trip_wrap_up: () => ok(wrapUp([MARKED])) });
    const { back, add } = listenToBack();
    try {
      await open();
      for (const focused of [false, true]) {
        mockFocused = focused;
        await act(() => {
          mockTopicChanged?.();
        });
      }
      await screen.findByRole('header', { name: 'What happened at the pickup?' });
      expect(await back()).toBe(true);
      expect(await screen.findByTestId('wrapup.seat')).toBeOnTheScreen();
    } finally {
      mockFocused = true;
      add.mockRestore();
    }
  });
});

describe('TripDayRoute: contesting the late-arrival mark from the wrap-up (M41)', () => {
  const LATE = (over: Record<string, unknown> = {}) => ({
    minutes: 8,
    mark: true,
    mark_status: 'pending',
    contest_until: T('23:00'),
    ...over,
  });
  const seatOf = (id: string, first: string, late: unknown) => ({
    booking_id: id,
    status: 'completed',
    arrival: { at: T('08:21'), source: 'driver_tap' },
    late,
    no_show: null,
    rider: person(first, 'Tannous', true),
  });
  const wrapUp = (seats: unknown[]) => ({
    trip_id: TRIP,
    trip_status: 'arrived',
    arrived_at: T('08:21'),
    bookings: seats,
  });
  const over = () => {
    mockNow = new Date('2026-12-18T08:25:00+02:00');
    current = page({ status: 'arrived', started_at: T('07:25'), arrived_at: T('08:21') });
  };

  it('shows one Contest the mark for the trip, asks why, warns about the note and sends late_arrival', async () => {
    over();
    let opened = false;
    const review = (l: unknown) => (opened ? { ...(l as object), mark_status: 'disputed' } : l);
    serve({
      get_trip_wrap_up: () =>
        ok(wrapUp([seatOf(BOOKING, 'Jad', review(LATE())), seatOf(OTHER, 'Lea', review(LATE()))])),
      open_contest: () => {
        opened = true;
        return ok({ dispute_id: OTHER, booking_id: BOOKING, status: 'disputed' });
      },
    });
    await renderWithI18n(<TripDayRoute />);
    expect(
      await screen.findAllByText('8 min after your promise: a late-arrival mark'),
    ).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Contest the mark/ })).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Contest the mark, Jad Tannous' }));
    expect(await screen.findByRole('header', { name: 'Why were you late?' })).toBeOnTheScreen();
    expect(
      screen.getByText('Only you and the moderators can read what you write here.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Police check' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findAllByText('8 min after your promise: mark under review')).toHaveLength(
      2,
    );
    expect(calls('open_contest')[0]?.args).toMatchObject({
      p_booking_id: BOOKING,
      p_subject: 'late_arrival',
      p_reason_code: 'police_check',
      p_note: null,
    });
    expect(screen.queryByRole('button', { name: /^Contest the mark/ })).not.toBeOnTheScreen();
  });

  it('reads the mark under review at once when the read after a sent late contest fails', async () => {
    over();
    let opened = false;
    serve({
      get_trip_wrap_up: () =>
        opened ? raised('internal', 500) : ok(wrapUp([seatOf(BOOKING, 'Jad', LATE())])),
      open_contest: () => {
        opened = true;
        return ok({ dispute_id: OTHER, booking_id: BOOKING, status: 'disputed' });
      },
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Contest the mark, Jad Tannous' }),
    );
    await fireEvent.press(await screen.findByRole('radio', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(
      await screen.findByText('8 min after your promise: mark under review'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Contest the mark/ })).not.toBeOnTheScreen();
    expect(calls('get_trip_wrap_up')).toHaveLength(2);
  });

  it('shows no link when the mark is already confirmed', async () => {
    over();
    serve({
      get_trip_wrap_up: () =>
        ok(wrapUp([seatOf(BOOKING, 'Jad', LATE({ mark_status: 'confirmed' }))])),
    });
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('8 min after your promise: a late-arrival mark');
    expect(screen.queryByRole('button', { name: /^Contest the mark/ })).not.toBeOnTheScreen();
  });

  it('comes back after a rating with the riders still to rate', async () => {
    over();
    const ride = (bookingId: string, first: string, last: string) => ({
      booking_id: bookingId,
      trip_id: TRIP,
      ratee_role: 'passenger',
      other: { user_id: OTHER, first_name: first, last_name: last, verified: true },
      direction: 'to_campus',
      campus_code: 'CST',
      departure_at: T('07:30'),
    });
    let rides = [ride(BOOKING, 'Jad', 'Tannous'), ride(OTHER, 'Maya', 'Aoun')];
    serve({
      get_trip_wrap_up: () => ok(wrapUp([])),
      list_pending_ratings: () => ok(rides),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Rate Jad Tannous' }));
    expect(mockPush).toHaveBeenCalledWith(`/rate/${BOOKING}`);
    // M48 is over the day, then left: the day renders again each time (here on a change of the trip).
    mockFocused = false;
    await act(() => {
      mockTopicChanged?.();
    });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Rate Jad Tannous' })).not.toBeOnTheScreen(),
    );
    rides = [ride(OTHER, 'Maya', 'Aoun')];
    mockFocused = true;
    await act(() => {
      mockTopicChanged?.();
    });
    expect(await screen.findByRole('button', { name: 'Rate Maya Aoun' })).toBeOnTheScreen();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Rate Jad Tannous' })).not.toBeOnTheScreen(),
    );
  });
});

describe('TripDayRoute: interrupting a running trip (03 TR-7; B38 leftovers)', () => {
  const running = () => {
    mockNow = new Date('2026-12-18T07:40:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:25') });
  };

  it('offers "Interrupt trip" only while the trip runs', async () => {
    await renderWithI18n(<TripDayRoute />);
    await screen.findByText('Next stop · 07:46');
    expect(screen.queryByRole('button', { name: 'Interrupt trip' })).not.toBeOnTheScreen();
    running();
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('button', { name: 'Interrupt trip' })).toBeOnTheScreen();
  });

  it('offers "Interrupt trip" on a trip the clock started and the driver has not tapped yet', async () => {
    // the server started the trip at departure: Start trip stays the primary (start_running), a breakdown still ends it
    mockNow = new Date('2026-12-18T07:40:00+02:00');
    current = page({ status: 'in_progress', started_at: T('07:25'), driver_started_at: null });
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('button', { name: 'Interrupt trip' })).toBeOnTheScreen();
  });

  it('asks first, sends interrupt_trip once, and reads the trip again', async () => {
    running();
    let interrupted = false;
    serve({
      interrupt_trip: () => {
        interrupted = true;
        return ok({
          trip_id: TRIP,
          status: 'cancelled',
          cancelled_booking_ids: [BOOKING],
          disputed_booking_ids: [],
        });
      },
      get_trip: () => ok(interrupted ? page({ status: 'cancelled' }) : current),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Interrupt trip' }));
    expect(await screen.findByRole('header', { name: 'Interrupt this trip?' })).toBeOnTheScreen();
    expect(calls('interrupt_trip')).toHaveLength(0);
    await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
    // The sheet's own button is the one in the sheet: the screen's text button has the same name.
    await fireEvent.press(screen.getByTestId('tripday.interrupt.sheet-confirm'));
    await waitFor(() => expect(calls('interrupt_trip')).toHaveLength(1));
    expect(calls('interrupt_trip')[0]?.args).toMatchObject({ p_trip_id: TRIP, p_reason: 'other' });
    await waitFor(() => expect(calls('get_trip').length).toBeGreaterThan(1));
  });
});

describe('TripDayRoute: without network (05 §4.1 S-OFF, S0-70)', () => {
  it("says offline on the driver's day, with the loaded trip kept", async () => {
    current = page();
    setConnection({ offline: true });
    try {
      await renderWithI18n(<TripDayRoute />);
      expect(await screen.findByText(/You're offline/)).toBeOnTheScreen();
      expect(screen.getByText('Jdeideh bridge')).toBeOnTheScreen();
    } finally {
      resetConnection();
    }
  });
});

it('names its sheet as it says the new height (05 §14)', async () => {
  const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  said.mockClear();
  await renderWithI18n(<TripDayRoute />);
  expect(await screen.findByText('Jdeideh bridge')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
  expect(said).toHaveBeenCalledWith(expect.stringMatching(/^Trip day, (half|full) height$/));
});

describe('TripDayRoute: Emergency (05 M36, X5)', () => {
  const emergency = () => screen.queryByRole('button', { name: 'Emergency' });
  afterEach(() => {
    mockUrgence = 'off';
  });

  it('offers it to the driver while X5 is on, and opens M50 with the trip', async () => {
    mockUrgence = 'on';
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Emergency' }));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/emergency',
      params: { tripId: TRIP },
    });
  });

  it('leaves it out of the screen reader while the Absent sheet asks', async () => {
    mockUrgence = 'on';
    mockNow = new Date('2026-12-18T07:52:00+02:00');
    await renderWithI18n(<TripDayRoute />);
    expect(await screen.findByRole('button', { name: 'Emergency' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Absent' }));
    expect(emergency()).not.toBeOnTheScreen();
  });

  const interrupt = async (reason: string, urgence: 'on' | 'off') => {
    mockUrgence = urgence;
    current = page({ status: 'in_progress' });
    serve({
      interrupt_trip: () =>
        ok({
          trip_id: TRIP,
          status: 'cancelled',
          cancelled_booking_ids: [BOOKING],
          disputed_booking_ids: [],
        }),
    });
    await renderWithI18n(<TripDayRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Interrupt trip' }));
    await fireEvent.press(await screen.findByRole('radio', { name: reason }));
    await fireEvent.press(screen.getByTestId('tripday.interrupt.sheet-confirm'));
    await waitFor(() => expect(calls('interrupt_trip')).toHaveLength(1));
    await waitFor(() => expect(calls('get_trip').length).toBeGreaterThan(1));
  };

  it.each(['Accident', 'Emergency'])(
    'opens M50 once a trip is interrupted for %s (03 TR-7), with no trip to share',
    async (reason) => {
      await interrupt(reason, 'on');
      expect(mockPush).toHaveBeenLastCalledWith('/emergency');
    },
  );

  it.each([
    ['Breakdown', 'on'],
    ['Accident', 'off'],
  ] as const)('opens nothing after %s with X5 %s', async (reason, urgence) => {
    await interrupt(reason, urgence);
    expect(mockPush).not.toHaveBeenCalledWith('/emergency');
  });
});
