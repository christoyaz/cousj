// M30 for one trip (05 M30, S0-111; B36 part 4c, DS-09): the driver's Edit trip page reads get_trip and edits the seats
// (never below the seats booked), the note, the departure ("Leave at") and, to a campus, the promise ("At CST
// by"); the start is shown, not edited. A time that changed is quoted first (trip-quote `edit`), and a quote that
// reaches the campus after the promise asks "Save anyway?" before update_trip is sent with the quote and the
// acknowledgement. "{{n}} passengers will be told and can cancel for free." shows when
// someone has a seat. Save changes sends only what changed, with the edit_seq the driver saw and no quote, then
// goes back to the trip; it cannot run before something changed. Another edit since (version_conflict) reads the
// trip again and shows it (05 S-STALE); another refusal shows its sentence. A trip that is not the caller's to
// edit says so. The Supabase client is a fake that answers as postgrest-js does. Queried by role and name.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { putPinResult, takePinResult } from '../../../lib/pin-result';
import { takePinStart } from '../../pin/pin-start';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { TopOffset } from '../../../ui/RibbonFrame';
import { EditTripRoute } from '../screens/EditTripRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockBack = jest.fn();
const mockPush = jest.fn();
// The page's latest focus effect: a test runs it when M17 goes back.
let mockFocus: (() => void) | null = null;
let mockParams: Record<string, string> = {};
let mockKeys = 0;
let mockSeries: Record<string, unknown> | null = null;
// X1: the extra's flag, the driver's cars and the car the trip has now.
let mockFlag = 'off';
let mockCars: object = { status: 'ready', cars: [] };
let mockTripCar: string | null = null;
let mockCarReads = 0;
jest.mock('../../../lib/feature-flags', () => ({
  useFeatureFlag: () => ({ state: mockFlag, retry: jest.fn() }),
}));
jest.mock('../../vehicles', () => ({
  ...jest.requireActual<object>('../../vehicles'),
  useMyVehicles: () => ({ state: mockCars, retry: jest.fn() }),
}));
// Set to hold the series read back, so it arrives after what the test does next.
let mockSeriesHeld: Promise<unknown> | null = null;

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    functions: {
      invoke: (name: string, options: { body: Record<string, unknown>; signal: AbortSignal }) => {
        const call = { name, args: options.body, signal: options.signal };
        mockCalls.push(call);
        return mockRespond(call).then((answer) =>
          answer.error === null
            ? { data: answer.data, error: null }
            : {
                data: null,
                error: { message: 'Edge Function returned a non-2xx status code' },
                response: new Response(JSON.stringify(answer.error), { status: answer.status }),
              },
        );
      },
    },
    from: () => ({
      select: (columns: string) => ({
        eq: () => ({
          limit: () => ({
            abortSignal: () => {
              if (columns === 'vehicle_id' && ++mockCarReads > 0)
                return Promise.resolve({
                  data: [{ vehicle_id: mockTripCar }],
                  error: null,
                  status: 200,
                });
              const answer = { data: [{ series: mockSeries }], error: null, status: 200 };
              return mockSeriesHeld === null
                ? Promise.resolve(answer)
                : mockSeriesHeld.then(() => answer);
            },
          }),
        }),
      }),
    }),
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  // The page is shown again when M17 goes back: the effect runs once its page is drawn.
  useFocusEffect: (effect: () => void) => {
    mockFocus = effect;
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]);
  },
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const CAMPUS = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';

/** get_trip's driver page: 3 seats, 1 booked, a note. */
const driverPage = {
  relation: 'driver',
  id: TRIP,
  status: 'scheduled',
  is_full: false,
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-16T05:30:00+00:00',
  latest_arrival_at: '2026-12-16T06:10:00+00:00',
  planned_arrival_at: '2026-12-16T05:52:00+00:00',
  seats_total: 3,
  seats_left: 2,
  edit_seq: 4,
  route_version: 1,
  route_status: 'ready',
  notes: 'Grey car.',
  route: null,
  driver: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: false },
  stops: [
    {
      seq: 0,
      kind: 'origin',
      label: 'Jounieh, Kaslik',
      point: { lat: 33.98, lng: 35.62 },
      eta_at: '2026-12-16T05:30:00+00:00',
      promised_at: null,
      status: 'pending',
    },
  ],
  co_riders: [],
  pending_requests_count: 0,
};

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: '{}' },
  status,
});
const byName =
  (answers: Record<string, () => Answer>) =>
  (call: Call): Promise<Answer> =>
    Promise.resolve((answers[call.name] ?? (() => raised('unexpected', 500)))());
const saved = ok({ trip_ids: [TRIP], edit_seq: 5, notified: 1 });

const save = () => screen.getByRole('button', { name: 'Save changes' });
const leaveAt = () => screen.getByRole('button', { name: 'Leave at' });
const arriveBy = () => screen.getByRole('button', { name: 'At CST by' });
/** Opens a time field's picker and picks the instant (the phone's picker answers a timestamp). */
async function pick(name: string, testID: string, iso: string) {
  // The iOS wheels stay open after a choice: a second pick turns them again.
  if (screen.queryByTestId(`${testID}-picker`) === null)
    await fireEvent.press(screen.getByRole('button', { name }));
  await fireEvent(screen.getByTestId(`${testID}-picker`), 'change', {
    nativeEvent: { timestamp: Date.parse(iso), utcOffset: 120 },
  });
}
const pickLeave = (iso: string) => pick('Leave at', 'trip.edit.leave-at', iso);
const pickArrive = (iso: string) => pick('At CST by', 'trip.edit.arrive-by', iso);

const QUOTE_ID = '3f0c1c52-8a57-4d0e-9a52-0d5d3a1f7b11';
/** trip-quote's answer in mode edit for a to_campus trip leaving at `departure` and reaching the campus at `arrival`. */
const editQuote = (departure: string, arrival: string, toCampus = true) =>
  ok({
    quote_id: QUOTE_ID,
    expires_at: '2026-12-16T05:20:00.000Z',
    route_version: 1,
    departure_at: departure,
    arrival_at: arrival,
    campus_eta_at: toCampus ? arrival : null,
    breaks_promise: false,
    late_by_s: toCampus ? 0 : null,
    estimated: false,
    shifts: [],
    route: '_p~iF~ps|U_ulLnnqC',
    stops: [
      {
        seq: 0,
        kind: 'origin',
        stop_id: '7b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b44',
        eta_at: departure,
      },
      {
        seq: 1,
        kind: 'destination',
        stop_id: '8b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b55',
        eta_at: arrival,
      },
    ],
  });
const names = () => mockCalls.map((c) => c.name);
const seats = () => screen.getByRole('adjustable', { name: 'Seats' });
const note = () => screen.getByLabelText('Note for passengers (optional)');

beforeEach(() => {
  mockCalls.length = 0;
  mockKeys = 0;
  mockBack.mockClear();
  mockPush.mockClear();
  mockParams = { tripId: TRIP };
  mockFlag = 'off';
  mockTripCar = null;
  mockCarReads = 0;
  mockRespond = byName({ get_trip: () => ok(driverPage), update_trip: () => saved });
});

describe('EditTripRoute and the keyboard', () => {
  it('lifts the note and Save above it on Android, whose window does not resize', async () => {
    const before = Platform.OS;
    Platform.OS = 'android';
    const draw = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    Platform.OS = before;
    const view = draw.mock.contexts.at(-1) as { props: { behavior?: string } };
    expect(view.props.behavior).toBe('padding');
    draw.mockRestore();
  });
});

describe('EditTripRoute (M30)', () => {
  it('titles the page, shows the seats and the note, the times as fields and the start as it is', async () => {
    await renderWithI18n(<EditTripRoute />);
    expect(await screen.findByRole('header', { name: 'Edit trip' })).toBeOnTheScreen();
    expect(seats()).toHaveAccessibilityValue({ min: 1, max: 4, now: 3, text: '3 seats' });
    expect(note()).toHaveDisplayValue('Grey car.');
    expect(visibleTexts()).toEqual(expect.arrayContaining(['Start', 'Jounieh, Kaslik']));
    // The departure and the promise are the Beirut times of the trip (05:30 and 06:10 UTC, +2 in winter).
    expect(leaveAt()).toHaveAccessibilityValue({ text: '07:30' });
    expect(arriveBy()).toHaveAccessibilityValue({ text: '08:10' });
    // The start is a row that opens the map (B36 pin edit).
    expect(screen.getByRole('button', { name: /^Start/u })).toBeOnTheScreen();
    expect(mockCalls.map((c) => c.name)).toEqual(['get_trip']);
  });

  it('tells the driver the passengers booked will be told and can cancel for free', async () => {
    await renderWithI18n(<EditTripRoute />);
    expect(
      await screen.findByText('1 passenger will be told and can cancel for free.'),
    ).toBeOnTheScreen();
  });

  it('says nothing of passengers when no one has a seat, and the seats may go down to 1', async () => {
    mockRespond = byName({ get_trip: () => ok({ ...driverPage, seats_left: 3 }) });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    expect(screen.queryByText(/will be told/)).toBeNull();
    expect(seats()).toHaveAccessibilityValue({ min: 1, now: 3 });
  });

  it('never goes below the seats booked', async () => {
    mockRespond = byName({ get_trip: () => ok({ ...driverPage, seats_total: 3, seats_left: 1 }) });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    expect(seats()).toHaveAccessibilityValue({ min: 2, max: 4, now: 3 });
    await fireEvent.press(screen.getByRole('button', { name: 'One seat fewer' }));
    expect(seats()).toHaveAccessibilityValue({ now: 2 });
    expect(screen.getByRole('button', { name: 'One seat fewer' })).toBeDisabled();
  });

  it('cannot save before something changed', async () => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    expect(save()).toBeDisabled();
    await fireEvent.changeText(note(), 'Grey car.  ');
    expect(save()).toBeDisabled();
  });

  it('sends only what changed with the edit_seq seen and no quote, then goes back to the trip', async () => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await fireEvent.press(screen.getByRole('button', { name: 'One seat more' }));
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockCalls[1]).toMatchObject({
      name: 'update_trip',
      args: {
        p_trip_id: TRIP,
        p_expected_edit_seq: 4,
        p_patch: { seats_total: 4 },
        p_scope: 'occurrence',
        p_ack_late_risk: false,
        p_client_request_id: '00000001-0000-4000-8000-000000000000',
      },
    });
    expect(mockCalls[1]?.args).not.toHaveProperty('p_route_quote_id');
  });

  it('sends the note trimmed, and an emptied note as none', async () => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await fireEvent.changeText(note(), '   ');
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockCalls[1]?.args.p_patch).toEqual({ notes: null });
  });

  it('reads the trip again on version_conflict and shows the latest version (S-STALE)', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => raised('version_conflict', 409),
    });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await fireEvent.changeText(note(), 'Blue car now.');
    mockRespond = byName({
      get_trip: () =>
        ok({ ...driverPage, edit_seq: 5, seats_total: 2, seats_left: 1, notes: 'White car.' }),
      update_trip: () => raised('version_conflict', 409),
    });
    await fireEvent.press(save());
    expect(
      await screen.findByText(
        'This trip changed while you were looking. Here is the latest version.',
      ),
    ).toBeOnTheScreen();
    await waitFor(() => expect(note()).toHaveDisplayValue('White car.'));
    expect(seats()).toHaveAccessibilityValue({ now: 2 });
    expect(mockCalls.map((c) => c.name)).toEqual(['get_trip', 'update_trip', 'get_trip']);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('keeps the form and says so when the read after version_conflict gets no answer', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => raised('version_conflict', 409),
    });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await fireEvent.changeText(note(), 'Blue car now.');
    const lost = { data: null, error: { message: 'Network request failed' }, status: 0 };
    mockRespond = byName({
      get_trip: () => lost,
      update_trip: () => raised('version_conflict', 409),
    });
    await fireEvent.press(save());
    expect(
      await screen.findByRole('button', { name: /Couldn't refresh\..*Try again/ }),
    ).toBeOnTheScreen();
    expect(note()).toHaveDisplayValue('Blue car now.');
    expect(screen.queryByText(/Here is the latest version/)).toBeNull();
  });

  it('still shows another refusal while the page could not be read again', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => raised('version_conflict', 409),
    });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await fireEvent.changeText(note(), 'Blue car now.');
    const lost = { data: null, error: { message: 'Network request failed' }, status: 0 };
    mockRespond = byName({
      get_trip: () => lost,
      update_trip: () => raised('version_conflict', 409),
    });
    await fireEvent.press(save());
    await screen.findByRole('button', { name: /Couldn't refresh\./ });
    mockRespond = byName({ update_trip: () => raised('invalid_state', 409) });
    await act(async () => {
      await fireEvent.press(save());
    });
    expect(screen.getByTestId('trip.edit.refusal')).toBeOnTheScreen();
  });

  it('shows another refusal and stays', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => raised('invalid_state', 409),
    });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await fireEvent.press(screen.getByRole('button', { name: 'One seat more' }));
    await act(async () => {
      await fireEvent.press(save());
    });
    expect(mockBack).not.toHaveBeenCalled();
    // invalid_state means the trip is not as it was seen: it is read again (S-STALE).
    expect(mockCalls.map((c) => c.name)).toEqual(['get_trip', 'update_trip', 'get_trip']);
    expect(screen.getByTestId('trip.edit.refusal')).toBeOnTheScreen();
  });

  it.each([
    ['a cancelled trip', ok({ ...driverPage, status: 'cancelled' })],
    ['a trip boarding', ok({ ...driverPage, status: 'boarding' })],
    ['a trip the caller does not drive', raised('not_found', 404)],
  ])('says %s can no longer be edited, with Back', async (_, answer) => {
    mockRespond = () => Promise.resolve(answer);
    await renderWithI18n(<EditTripRoute />);
    expect(await screen.findByText('This trip can no longer be edited.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('shows a failed read with Try again', async () => {
    mockRespond = () =>
      Promise.resolve({
        data: null,
        error: { message: 'TypeError: Network request failed' },
        status: 0,
      });
    await renderWithI18n(<EditTripRoute />);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    mockRespond = byName({ get_trip: () => ok(driverPage) });
    await fireEvent.press(retry);
    expect(await screen.findByRole('header', { name: 'Edit trip' })).toBeOnTheScreen();
  });

  it('a failed read has Get help, which opens M67 (B26)', async () => {
    mockRespond = () =>
      Promise.resolve({
        data: null,
        error: { message: 'TypeError: Network request failed' },
        status: 0,
      });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Get help' }));
    expect(mockPush).toHaveBeenLastCalledWith('/help');
  });

  describe('the departure and the promise (DS-09)', () => {
    const NEW_LEAVE = '2026-12-16T05:45:00.000Z'; // 07:45 in Beirut
    const withQuote = (arrival: string, leave = NEW_LEAVE) => {
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        'trip-quote': () => editQuote(leave, arrival),
        update_trip: () => saved,
      });
    };

    it('moves the departure: quotes it, then updates the trip with the quote and goes back', async () => {
      withQuote('2026-12-16T06:05:00.000Z'); // 08:05, inside the promise (08:10)
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      expect(leaveAt()).toHaveAccessibilityValue({ text: '07:45' });
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(names()).toEqual(['get_trip', 'trip-quote', 'update_trip']);
      expect(mockCalls[1]?.args).toEqual({ mode: 'edit', trip_id: TRIP, departure_at: NEW_LEAVE });
      expect(mockCalls[2]?.args).toMatchObject({
        p_trip_id: TRIP,
        p_expected_edit_seq: 4,
        p_patch: { departure_at: NEW_LEAVE },
        p_route_quote_id: QUOTE_ID,
        p_ack_late_risk: false,
      });
      expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeNull();
    });

    it('Save again after a lost answer is the same save: the quote and the key are reused (05 §7.3)', async () => {
      let quotes = 0;
      let updates = 0;
      mockRespond = (call) => {
        if (call.name === 'get_trip') return Promise.resolve(ok(driverPage));
        if (call.name === 'update_trip') {
          updates += 1;
          return Promise.resolve(
            updates === 1
              ? { data: null, error: { message: 'TypeError: Network request failed' }, status: 0 }
              : saved,
          );
        }
        quotes += 1;
        const answer = editQuote(NEW_LEAVE, '2026-12-16T06:05:00.000Z');
        return Promise.resolve({
          ...answer,
          data: {
            ...(answer.data as object),
            quote_id: `3f0c1c52-8a57-4d0e-9a52-0d5d3a1f7b1${String(quotes)}`,
          },
        });
      };
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await waitFor(() => expect(updates).toBe(1));
      await waitFor(() => expect(save()).toBeEnabled());
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      const sent = mockCalls.filter((c) => c.name === 'update_trip');
      expect(sent).toHaveLength(2);
      expect(sent[1]?.args).toEqual(sent[0]?.args);
      expect(quotes).toBe(1);
    });

    it('a changed time after a lost answer is a new save: quoted again, with its own key', async () => {
      let updates = 0;
      mockRespond = (call) => {
        if (call.name === 'get_trip') return Promise.resolve(ok(driverPage));
        if (call.name === 'update_trip') {
          updates += 1;
          return Promise.resolve(
            updates === 1
              ? { data: null, error: { message: 'TypeError: Network request failed' }, status: 0 }
              : saved,
          );
        }
        return Promise.resolve(editQuote(NEW_LEAVE, '2026-12-16T06:05:00.000Z'));
      };
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await waitFor(() => expect(updates).toBe(1));
      await waitFor(() => expect(save()).toBeEnabled());
      await pickLeave('2026-12-16T05:50:00.000Z');
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      const sent = mockCalls.filter((c) => c.name === 'update_trip');
      expect(sent[1]?.args.p_client_request_id).not.toBe(sent[0]?.args.p_client_request_id);
      expect(names().filter((n) => n === 'trip-quote')).toHaveLength(2);
    });

    it('moves the promise alone: quotes the departure as it is, sends only the new promise', async () => {
      withQuote('2026-12-16T05:52:00.000Z', '2026-12-16T05:30:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickArrive('2026-12-16T06:25:00.000Z'); // 08:25
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(mockCalls[1]?.args).toEqual({
        mode: 'edit',
        trip_id: TRIP,
        departure_at: '2026-12-16T05:30:00.000Z',
      });
      expect(mockCalls[2]?.args).toMatchObject({
        p_patch: { latest_arrival_at: '2026-12-16T06:25:00.000Z' },
        p_route_quote_id: QUOTE_ID,
        p_ack_late_risk: false,
      });
      expect(mockCalls[2]?.args.p_patch).not.toHaveProperty('departure_at');
    });

    it('sends the seats and the note with a time in the same update', async () => {
      withQuote('2026-12-16T06:05:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await fireEvent.press(screen.getByRole('button', { name: 'One seat more' }));
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalled());
      expect(mockCalls[2]?.args.p_patch).toEqual({ seats_total: 4, departure_at: NEW_LEAVE });
    });

    it('a seats change alone asks for no quote', async () => {
      withQuote('2026-12-16T06:05:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await fireEvent.press(screen.getByRole('button', { name: 'One seat more' }));
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalled());
      expect(names()).toEqual(['get_trip', 'update_trip']);
    });

    it('putting the time back to what it was is no change', async () => {
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      expect(save()).toBeEnabled();
      await pickLeave('2026-12-16T05:30:00.000Z');
      expect(save()).toBeDisabled();
    });

    it('a quote that reaches the campus after the promise asks "Save anyway?" and sends nothing yet', async () => {
      withQuote('2026-12-16T06:20:00.000Z'); // 08:20, ten minutes after the promise (08:10)
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      expect(await screen.findByRole('header', { name: 'Save anyway?' })).toBeOnTheScreen();
      expect(
        screen.getByText(
          'With this change you would reach CST at about 08:20, 10 min after your promise (08:10). The late-arrival rules still apply.',
        ),
      ).toBeOnTheScreen();
      expect(names()).toEqual(['get_trip', 'trip-quote']);
      expect(mockBack).not.toHaveBeenCalled();
    });

    it('while "Save anyway?" is open the page behind is hidden and takes no change: what was judged is what is sent', async () => {
      withQuote('2026-12-16T06:20:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await screen.findByRole('header', { name: 'Save anyway?' });
      // Screen readers cannot reach the fields under the sheet.
      expect(screen.queryByRole('button', { name: 'At CST by' })).toBeNull();
      expect(screen.queryByRole('adjustable', { name: 'Seats' })).toBeNull();
      // A change that still gets through (a tap on a hidden control) is not taken.
      await fireEvent.press(screen.getByRole('button', { name: 'One seat more', hidden: true }));
      await fireEvent.press(await screen.findByRole('button', { name: 'Save anyway' }));
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(mockCalls[2]?.args.p_patch).toEqual({ departure_at: NEW_LEAVE });
    });

    it('"Save anyway" sends the quote with the late risk acknowledged', async () => {
      withQuote('2026-12-16T06:20:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await fireEvent.press(await screen.findByRole('button', { name: 'Save anyway' }));
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(mockCalls[2]).toMatchObject({
        name: 'update_trip',
        args: { p_route_quote_id: QUOTE_ID, p_ack_late_risk: true },
      });
    });

    it('an earlier promise than the drive allows is judged against the new promise, not the old', async () => {
      // The drive reaches the campus at 07:52 (05:52 UTC): within the old promise (08:10), after the new (07:45).
      withQuote('2026-12-16T05:52:00.000Z', '2026-12-16T05:30:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickArrive('2026-12-16T05:45:00.000Z'); // 07:45
      await fireEvent.press(save());
      expect(await screen.findByRole('header', { name: 'Save anyway?' })).toBeOnTheScreen();
      expect(
        screen.getByText(/at about 07:52, 7 min after your promise \(07:45\)/),
      ).toBeOnTheScreen();
    });

    it('"Cancel" leaves the page as it was and sends nothing', async () => {
      withQuote('2026-12-16T06:20:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await fireEvent.press(await screen.findByRole('button', { name: 'Cancel' }));
      await waitFor(() =>
        expect(screen.queryByRole('header', { name: 'Save anyway?' })).toBeNull(),
      );
      expect(names()).toEqual(['get_trip', 'trip-quote']);
      expect(leaveAt()).toHaveAccessibilityValue({ text: '07:45' });
      expect(mockBack).not.toHaveBeenCalled();
    });

    it('changing the time after a warning quotes the new time again', async () => {
      withQuote('2026-12-16T06:20:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await fireEvent.press(await screen.findByRole('button', { name: 'Cancel' }));
      await waitFor(() =>
        expect(screen.queryByRole('header', { name: 'Save anyway?' })).toBeNull(),
      );
      await pickLeave('2026-12-16T05:40:00.000Z'); // 07:40
      withQuote('2026-12-16T06:00:00.000Z', '2026-12-16T05:40:00.000Z');
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(names()).toEqual(['get_trip', 'trip-quote', 'trip-quote', 'update_trip']);
      expect(mockCalls[3]?.args).toMatchObject({ p_ack_late_risk: false });
    });

    it('from a campus the promise is not asked for, and no quote is late', async () => {
      mockRespond = byName({
        get_trip: () => ok({ ...driverPage, direction: 'from_campus', latest_arrival_at: null }),
        'trip-quote': () => editQuote(NEW_LEAVE, '2026-12-16T06:30:00.000Z', false),
        update_trip: () => saved,
      });
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      expect(screen.queryByRole('button', { name: /^At CST by/ })).toBeNull();
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(mockCalls[2]?.args).toMatchObject({ p_ack_late_risk: false });
    });

    it('a refused quote shows its sentence, sends no update and stays', async () => {
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        'trip-quote': () => raised('route_changed', 409),
      });
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await act(async () => {
        await fireEvent.press(save());
      });
      expect(screen.getByTestId('trip.edit.refusal')).toBeOnTheScreen();
      expect(
        await screen.findByText('This trip changed while you were looking. Refresh and try again.'),
      ).toBeOnTheScreen();
      // route_changed: the trip is read again (S-STALE), nothing is updated.
      expect(names()).toEqual(['get_trip', 'trip-quote', 'get_trip']);
      expect(mockBack).not.toHaveBeenCalled();
      expect(leaveAt()).toHaveAccessibilityValue({ text: '07:45' });
    });

    it('an update refused after the quote (the quote ran out) shows its sentence and asks again next time', async () => {
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        'trip-quote': () => editQuote(NEW_LEAVE, '2026-12-16T06:05:00.000Z'),
        update_trip: () => raised('quote_expired', 409),
      });
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await act(async () => {
        await fireEvent.press(save());
      });
      expect(
        await screen.findByText('This trip changed while you were looking. Refresh and try again.'),
      ).toBeOnTheScreen();
      expect(mockBack).not.toHaveBeenCalled();
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        'trip-quote': () => editQuote(NEW_LEAVE, '2026-12-16T06:05:00.000Z'),
        update_trip: () => saved,
      });
      await act(async () => {
        await fireEvent.press(save());
      });
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(names().filter((name) => name === 'trip-quote')).toHaveLength(2);
    });

    /** trip-quote waits for `release`, the other calls answer at once. */
    const slowQuote = (arrival: string) => {
      const held: { release: (answer: Answer) => void } = { release: () => undefined };
      mockRespond = (call) =>
        call.name === 'trip-quote'
          ? new Promise<Answer>((resolve) => {
              held.release = resolve;
            })
          : byName({ get_trip: () => ok(driverPage), update_trip: () => saved })(call);
      return { held, answer: editQuote(NEW_LEAVE, arrival) };
    };

    it('keeps the fields as they are while the quote runs: a change then is not lost into the update', async () => {
      const { held, answer } = slowQuote('2026-12-16T06:05:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE); // 07:45
      await fireEvent.press(save());
      await waitFor(() => expect(names()).toContain('trip-quote'));
      // A second pick and a seat change while the quote is out must not change what was quoted.
      await pickLeave('2026-12-16T06:00:00.000Z'); // 08:00
      await fireEvent.press(screen.getByRole('button', { name: 'One seat more' }));
      expect(leaveAt()).toHaveAccessibilityValue({ text: '07:45' });
      expect(seats()).toHaveAccessibilityValue({ now: 3 });
      await act(() => {
        held.release(answer);
      });
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(mockCalls.at(-1)?.args.p_patch).toEqual({ departure_at: NEW_LEAVE });
    });

    it('shows Save as busy while the quote runs', async () => {
      const { held, answer } = slowQuote('2026-12-16T06:05:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      expect(save()).not.toBeBusy();
      await fireEvent.press(save());
      await waitFor(() => expect(save()).toBeBusy());
      await act(() => {
        held.release(answer);
      });
      await waitFor(() => expect(mockBack).toHaveBeenCalled());
    });

    it('opens the picker at the time shown, not the one the trip had', async () => {
      withQuote('2026-12-16T06:05:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      expect(screen.getByTestId('trip.edit.leave-at-picker')).toHaveProp(
        'date',
        Date.parse(NEW_LEAVE),
      );
      await pickArrive('2026-12-16T06:25:00.000Z');
      expect(screen.getByTestId('trip.edit.arrive-by-picker')).toHaveProp(
        'date',
        Date.parse('2026-12-16T06:25:00.000Z'),
      );
    });

    it('a campus arrival exactly at the promise asks nothing', async () => {
      withQuote('2026-12-16T06:10:00.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(mockCalls[2]?.args).toMatchObject({ p_ack_late_risk: false });
    });

    it('rounds the minutes late up: 9 min 1 s is told as 10 min', async () => {
      withQuote('2026-12-16T06:19:01.000Z');
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      expect(await screen.findByText(/10 min after your promise/)).toBeOnTheScreen();
    });

    it('"Save anyway" refused: the sheet closes and the refusal is shown', async () => {
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        'trip-quote': () => editQuote(NEW_LEAVE, '2026-12-16T06:20:00.000Z'),
        update_trip: () => raised('version_conflict', 409),
      });
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await fireEvent.press(save());
      await fireEvent.press(await screen.findByRole('button', { name: 'Save anyway' }));
      await waitFor(() =>
        expect(screen.queryByRole('header', { name: 'Save anyway?' })).toBeNull(),
      );
      expect(screen.getByTestId('trip.edit.refusal')).toBeOnTheScreen();
      expect(mockBack).not.toHaveBeenCalled();
    });

    it.each([
      ['route_changed', 'trip-quote', 409],
      ['quote_expired', 'update_trip', 409],
      ['invalid_state', 'update_trip', 409],
    ])('%s reads the trip again (S-STALE)', async (code, source, status) => {
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        'trip-quote': () =>
          source === 'trip-quote'
            ? raised(code, status)
            : editQuote(NEW_LEAVE, '2026-12-16T06:05:00.000Z'),
        update_trip: () => raised(code, status),
      });
      await renderWithI18n(<EditTripRoute />);
      await screen.findByRole('header', { name: 'Edit trip' });
      await pickLeave(NEW_LEAVE);
      await act(async () => {
        await fireEvent.press(save());
      });
      await waitFor(() => expect(names().filter((name) => name === 'get_trip')).toHaveLength(2));
    });
  });
});

describe("the trip's point moved on the map (B36 pin edit, 05 M30 → M17)", () => {
  const NEW = { lat: 33.97512, lng: 35.61234, label: 'Zouk Mosbeh, main road' };
  const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`, 'u') });
  const withPinQuote = () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      'trip-quote': () => editQuote('2026-12-16T05:30:00.000Z', '2026-12-16T06:00:00.000Z'),
      update_trip: () => saved,
    });
  };
  /** A trip from the campus: the campus first, the driver's end last. */
  const fromCampus = {
    ...driverPage,
    direction: 'from_campus',
    latest_arrival_at: null,
    stops: [
      {
        ...driverPage.stops[0],
        kind: 'origin',
        label: 'CST Mar Roukoz',
        point: { lat: 33.8654, lng: 35.5635 },
      },
      {
        ...driverPage.stops[0],
        seq: 1,
        kind: 'destination',
        label: 'Jounieh, Kaslik',
        point: { lat: 33.98, lng: 35.62 },
      },
    ],
  };
  /** The driver opens the map from the row and confirms a point: M17 puts it and goes back. */
  const returnFromMap = async (purpose: 'departure' | 'destination', point: typeof NEW) => {
    await fireEvent.press(row(purpose === 'departure' ? 'Start' : 'End'));
    putPinResult(purpose, point);
    await act(() => {
      mockFocus?.();
    });
  };
  afterEach(() => {
    takePinResult('departure');
    takePinResult('destination');
    takePinStart('departure');
    takePinStart('destination');
  });

  it('to a campus the Start row opens the map for the departure, starting at the stop', async () => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    expect(row('Start')).toBeEnabled();
    await fireEvent.press(row('Start'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/pin',
      params: { purpose: 'departure', direction: 'to_campus', campus: CAMPUS },
    });
    expect(takePinStart('departure')).toEqual({ lat: 33.98, lng: 35.62 });
  });

  it('from a campus the End row opens the map for the destination', async () => {
    mockRespond = byName({ get_trip: () => ok(fromCampus), update_trip: () => saved });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await fireEvent.press(row('End'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/pin',
      params: { purpose: 'destination', direction: 'from_campus', campus: CAMPUS },
    });
    expect(takePinStart('destination')).toEqual({ lat: 33.98, lng: 35.62 });
  });

  it('a point handed back shows its label, turns Save on, is quoted and then sent with its label', async () => {
    withPinQuote();
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('departure', { ...NEW, lat: 33.975123, lng: 35.612344 });
    expect(row('Start')).toHaveTextContent(/Zouk Mosbeh, main road/u);
    expect(save()).toBeEnabled();
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(names()).toEqual(['get_trip', 'trip-quote', 'update_trip']);
    expect(mockCalls[1]?.args).toEqual({
      mode: 'edit',
      trip_id: TRIP,
      departure_at: '2026-12-16T05:30:00.000Z',
      pin: { lat: 33.97512, lng: 35.61234 },
    });
    expect(mockCalls[2]?.args).toMatchObject({
      p_patch: { pin: NEW },
      p_route_quote_id: QUOTE_ID,
    });
  });

  it('from a campus the new end is quoted and sent the same way', async () => {
    mockRespond = byName({
      get_trip: () => ok(fromCampus),
      'trip-quote': () => editQuote('2026-12-16T05:30:00.000Z', '2026-12-16T06:00:00.000Z', false),
      update_trip: () => saved,
    });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('destination', NEW);
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockCalls[1]?.args).toMatchObject({ pin: { lat: 33.97512, lng: 35.61234 } });
    expect(mockCalls[2]?.args).toMatchObject({ p_patch: { pin: NEW } });
  });

  it('a point beside the time: one quote carries both, and the late check still runs', async () => {
    withPinQuote();
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('departure', NEW);
    await pickLeave('2026-12-16T05:45:00.000Z');
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(names().filter((n) => n === 'trip-quote')).toHaveLength(1);
    expect(mockCalls[1]?.args).toMatchObject({
      departure_at: '2026-12-16T05:45:00.000Z',
      pin: { lat: 33.97512, lng: 35.61234 },
    });
  });

  it('a refused pin shows its sentence, sends nothing more, and the next Save asks again', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      'trip-quote': () => raised('pin_off_road', 400),
      update_trip: () => saved,
    });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('departure', NEW);
    await fireEvent.press(save());
    expect(
      await screen.findByText(
        "We can't find a road route from this point. Move the pin closer to a road.",
      ),
    ).toBeOnTheScreen();
    expect(names()).toEqual(['get_trip', 'trip-quote']);
    expect(mockBack).not.toHaveBeenCalled();
    expect(save()).toBeEnabled();
  });

  it('a point equal to the stop is no change', async () => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('departure', { lat: 33.98, lng: 35.62, label: 'Jounieh, Kaslik' });
    expect(save()).toBeDisabled();
  });

  it('a point handed back for the other direction is dropped', async () => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await fireEvent.press(row('Start'));
    putPinResult('destination', NEW);
    await act(() => {
      mockFocus?.();
    });
    expect(save()).toBeDisabled();
    expect(takePinResult('destination')).toBeNull();
  });

  it('a point left behind never fills another trip: the page takes only what it opened the map for', async () => {
    putPinResult('departure', NEW);
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    expect(save()).toBeDisabled();
    expect(takePinResult('departure')).toBeNull();
    // Nor one that arrives after a focus the page did not ask for.
    putPinResult('departure', NEW);
    await act(() => {
      mockFocus?.();
    });
    expect(save()).toBeDisabled();
    expect(takePinResult('departure')).toBeNull();
  });

  it('a point within a metre of the stop is no change', async () => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('departure', { lat: 33.98, lng: 35.62001, label: 'Jounieh, Kaslik' });
    expect(save()).toBeDisabled();
    await returnFromMap('departure', { lat: 33.98002, lng: 35.62, label: 'Jounieh, Kaslik' });
    expect(save()).toBeEnabled();
  });

  it('a newer version of the trip drops the point, as it does the rest of the form', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      'trip-quote': () => editQuote('2026-12-16T05:30:00.000Z', '2026-12-16T06:00:00.000Z'),
      update_trip: () => raised('version_conflict', 409),
    });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('departure', NEW);
    mockRespond = byName({
      get_trip: () => ok({ ...driverPage, edit_seq: 5 }),
      'trip-quote': () => editQuote('2026-12-16T05:30:00.000Z', '2026-12-16T06:00:00.000Z'),
      update_trip: () => raised('version_conflict', 409),
    });
    await fireEvent.press(save());
    await screen.findByText(
      'This trip changed while you were looking. Here is the latest version.',
    );
    await waitFor(() => expect(row('Start')).toHaveTextContent(/Jounieh, Kaslik/u));
    expect(save()).toBeDisabled();
  });

  it('the same save after a lost answer reuses the quote and the key', async () => {
    let updates = 0;
    let quotes = 0;
    mockRespond = (call) => {
      if (call.name === 'get_trip') return Promise.resolve(ok(driverPage));
      if (call.name === 'update_trip') {
        updates += 1;
        return Promise.resolve(
          updates === 1
            ? { data: null, error: { message: 'TypeError: Network request failed' }, status: 0 }
            : saved,
        );
      }
      quotes += 1;
      return Promise.resolve(editQuote('2026-12-16T05:30:00.000Z', '2026-12-16T06:00:00.000Z'));
    };
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('departure', NEW);
    await fireEvent.press(save());
    await waitFor(() => expect(updates).toBe(1));
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(quotes).toBe(1);
    const sent = mockCalls.filter((c) => c.name === 'update_trip');
    expect(sent[1]?.args.p_client_request_id).toBe(sent[0]?.args.p_client_request_id);
  });

  it('a point that makes the campus arrival late asks "Save anyway?" with words that fit a move of the point', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      'trip-quote': () => editQuote('2026-12-16T05:30:00.000Z', '2026-12-16T06:20:00.000Z'),
      update_trip: () => saved,
    });
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('departure', NEW);
    await fireEvent.press(save());
    expect(
      await screen.findByText(
        /With this change you would reach CST at about 08:20, 10 min after your promise/u,
      ),
    ).toBeOnTheScreen();
    expect(names()).toEqual(['get_trip', 'trip-quote']);
  });

  it('is locked while the quote is out, as the time is', async () => {
    let release: (a: Answer) => void = () => undefined;
    mockRespond = (call) =>
      call.name === 'trip-quote'
        ? new Promise<Answer>((resolve) => {
            release = resolve;
          })
        : byName({ get_trip: () => ok(driverPage) })(call);
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await returnFromMap('departure', NEW);
    mockPush.mockClear();
    await fireEvent.press(save());
    await fireEvent.press(row('Start'));
    expect(mockPush).not.toHaveBeenCalled();
    await act(() => {
      release(editQuote('2026-12-16T05:30:00.000Z', '2026-12-16T06:00:00.000Z'));
    });
  });

  it('on every week the point is for this day alone, and the series gets none of it', async () => {
    mockSeries = {
      id: '8a2b4c6d-1e3f-4a5b-9c7d-0e1f2a3b4c5d',
      weekdays: [3],
      status: 'active',
      edit_seq: 7,
      local_departure_time: '07:30:00',
      local_latest_arrival_time: '08:10:00',
      seats_total: 3,
      notes: 'Grey car.',
    };
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      'trip-quote': () => editQuote('2026-12-16T05:30:00.000Z', '2026-12-16T06:00:00.000Z'),
      update_trip: () => saved,
      update_trip_series: () =>
        ok({
          series_id: '8a2b4c6d-1e3f-4a5b-9c7d-0e1f2a3b4c5d',
          edit_seq: 8,
          made_trip_ids: [TRIP],
        }),
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Every Wednesday' }));
    await returnFromMap('departure', NEW);
    expect(screen.getByText('A new point is saved for this day only.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'One seat more' }));
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    const series = mockCalls.find((c) => c.name === 'update_trip_series');
    expect(series?.args.p_patch).toEqual({ seats_total: 4 });
    expect(JSON.stringify(series?.args)).not.toContain('pin');
    mockSeries = null;
  });
});

describe('EditTripRoute under the ribbon', () => {
  it('counts what the ribbon takes when it clears the keyboard (05 §4.7)', async () => {
    const draw = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
    await renderWithI18n(
      <TopOffset.Provider value={72}>
        <EditTripRoute />
      </TopOffset.Provider>,
    );
    await screen.findByRole('header', { name: 'Edit trip' });
    const view = draw.mock.contexts.at(-1) as { props: { keyboardVerticalOffset?: number } };
    expect(view.props.keyboardVerticalOffset).toBe(72);
    draw.mockRestore();
  });
});

describe('EditTripRoute on a weekly trip (S0-111, DS-06)', () => {
  const SERIES = '8a2b4c6d-1e3f-4a5b-9c7d-0e1f2a3b4c5d';
  // The series as this Wednesday still is: 07:30, at campus by 08:10 (Beirut), 3 seats.
  const series = {
    id: SERIES,
    weekdays: [3],
    status: 'active',
    edit_seq: 7,
    local_departure_time: '07:30:00',
    local_latest_arrival_time: '08:10:00',
    seats_total: 3,
    notes: 'Grey car.',
  };
  const updated = ok({ series_id: SERIES, edit_seq: 8, made_trip_ids: [TRIP] });
  const every = () => screen.findByRole('radio', { name: 'Every Wednesday' });

  beforeEach(() => {
    mockCalls.length = 0;
    mockBack.mockClear();
    mockParams = { tripId: TRIP };
    mockSeries = series;
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => saved,
      update_trip_series: () => updated,
    });
  });
  afterEach(() => {
    mockSeries = null;
  });
  const names = () => mockCalls.map((call) => call.name);
  const changeSeats = async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'One seat more' }));
  };

  it('starts on this day alone, and saves only the trip', async () => {
    await renderWithI18n(<EditTripRoute />);
    expect(await every()).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /^Only / })).toBeChecked();
    await changeSeats();
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(names()).toEqual(['get_trip', 'update_trip']);
  });

  it('every week: changes the series with what changed, then this trip', async () => {
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    expect(screen.getByText(/take the times, seats and note shown here/)).toBeOnTheScreen();
    await changeSeats();
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(names()).toEqual(['get_trip', 'update_trip_series', 'update_trip']);
    expect(mockCalls[1]?.args).toMatchObject({ p_series_id: SERIES, p_expected_edit_seq: 7 });
    expect(mockCalls[1]?.args.p_patch).toEqual({ seats_total: 4 });
  });

  it('every week: a new time goes to the series as a Beirut clock time, after the quote', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      'trip-quote': () => editQuote('2026-12-16T05:40:00.000Z', '2026-12-16T06:02:00.000Z'),
      update_trip: () => saved,
      update_trip_series: () => updated,
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await pick('Leave at', 'trip.edit.leave-at', '2026-12-16T05:40:00.000Z');
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(names()).toEqual(['get_trip', 'trip-quote', 'update_trip_series', 'update_trip']);
    expect(mockCalls[2]?.args.p_patch).toEqual({ departure_time: '07:40' });
  });

  it('every week: a refused series change leaves the trip as it is and says why', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip_series: () => raised('rate_limited', 429),
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    await waitFor(() => expect(screen.getByTestId('trip.edit.refusal')).toBeOnTheScreen());
    expect(names()).toEqual(['get_trip', 'update_trip_series']);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('every week: after the trip is refused, the next Save compares with the series as saved', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => raised('rate_limited', 429),
      update_trip_series: () => updated,
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    await waitFor(() => expect(screen.getByTestId('trip.edit.refusal')).toBeOnTheScreen());
    // The page is back on this day alone, so nothing undoes the weeks just saved without being asked.
    expect(screen.getByRole('radio', { name: /^Only / })).toBeChecked();
    // Back to this day's own 3 seats: the trip has nothing to write, the series (now 4) does, at its new version.
    await fireEvent.press(await every());
    await fireEvent.press(screen.getByRole('button', { name: 'One seat fewer' }));
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    const sent = mockCalls.filter((call) => call.name === 'update_trip_series');
    expect(sent.map((call) => [call.args.p_expected_edit_seq, call.args.p_patch])).toEqual([
      [7, { seats_total: 4 }],
      [8, { seats_total: 3 }],
    ]);
  });

  const refusal = () => screen.findByTestId('trip.edit.refusal');

  it('every week: what differs from the series is sent, not only what differs from this day', async () => {
    // The series is earlier than this day: the screen shows 07:30 and 08:10, so every week gets them.
    mockSeries = {
      ...series,
      local_departure_time: '07:20:00',
      local_latest_arrival_time: '08:00:00',
    };
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    expect(save()).toBeDisabled();
    await fireEvent.press(await every());
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    // This day already has them, so only the series is written.
    expect(names()).toEqual(['get_trip', 'update_trip_series']);
    expect(mockCalls[1]?.args.p_patch).toEqual({
      departure_time: '07:30',
      latest_arrival_time: '08:10',
    });
  });

  it('every week: a trip refused after the series was saved says every week was kept', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => raised('rate_limited', 429),
      update_trip_series: () => updated,
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    await refusal();
    expect(screen.getByText(/^Saved for the coming weeks, but not for this day/)).toBeOnTheScreen();
  });

  it('every week: a series changed elsewhere is read again, and the trip is not sent', async () => {
    let conflict = true;
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => saved,
      update_trip_series: () => {
        if (!conflict) return updated;
        conflict = false;
        mockSeries = { ...series, edit_seq: 9 };
        return raised('version_conflict', 409);
      },
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    await refusal();
    expect(screen.getByText(/weekly trip changed/)).toBeOnTheScreen();
    expect(names()).toEqual(['get_trip', 'update_trip_series']);
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    const sent = mockCalls.filter((call) => call.name === 'update_trip_series');
    expect(sent.map((call) => call.args.p_expected_edit_seq)).toEqual([7, 9]);
  });

  it('every week: a series that cannot be read again never saves this day in silence', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => saved,
      update_trip_series: () => {
        mockSeries = null;
        return raised('invalid_state', 409);
      },
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    await refusal();
    await fireEvent.press(save());
    await waitFor(() =>
      expect(names().filter((name) => name === 'update_trip_series')).toHaveLength(2),
    );
    expect(names()).not.toContain('update_trip');
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('every week: a trip read again after the weeks were saved offers no silent way back', async () => {
    let reads = 0;
    mockRespond = byName({
      get_trip: () => ok({ ...driverPage, edit_seq: reads++ === 0 ? 4 : 5 }),
      update_trip: () => raised('version_conflict', 409),
      update_trip_series: () => updated,
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    await waitFor(() => expect(names().filter((name) => name === 'get_trip')).toHaveLength(2));
    await waitFor(() => expect(save()).toBeDisabled());
  });

  it('every week: a weekly trip that ended meanwhile is said so, and only then this day alone', async () => {
    mockRespond = byName({
      get_trip: () => ok(driverPage),
      update_trip: () => saved,
      update_trip_series: () => {
        mockSeries = { ...series, status: 'ended' };
        return raised('invalid_state', 409);
      },
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    await refusal();
    await waitFor(() =>
      expect(screen.queryByRole('radio', { name: 'Every Wednesday' })).toBeNull(),
    );
    await fireEvent.press(save());
    expect(await screen.findByText(/The weekly trip has ended/)).toBeOnTheScreen();
    expect(names()).not.toContain('update_trip');
  });

  it('every week: nothing is pressed twice while the series is being saved', async () => {
    mockRespond = (call) =>
      call.name === 'update_trip_series'
        ? new Promise<Answer>(() => {})
        : byName({ get_trip: () => ok(driverPage) })(call);
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    expect(screen.getByRole('radio', { name: 'Every Wednesday' })).toBeDisabled();
    await changeSeats();
    expect(names()).toEqual(['get_trip', 'update_trip_series']);
  });

  it('a newer trip read behind "Save anyway?" closes it, and nothing is sent for the old one', async () => {
    const LEAVE = '2026-12-16T05:45:00.000Z';
    let reads = 0;
    let quotes = 0;
    let release: (answer: Answer) => void = () => undefined;
    mockRespond = (call) => {
      if (call.name === 'get_trip') {
        reads += 1;
        if (reads === 1) return Promise.resolve(ok(driverPage));
        return new Promise<Answer>((resolve) => {
          release = resolve;
        });
      }
      if (call.name !== 'trip-quote') return Promise.resolve(raised('version_conflict', 409));
      quotes += 1;
      return Promise.resolve(
        editQuote(LEAVE, quotes === 1 ? '2026-12-16T06:05:00.000Z' : '2026-12-16T06:20:00.000Z'),
      );
    };
    await renderWithI18n(<EditTripRoute />);
    await every();
    await pick('Leave at', 'trip.edit.leave-at', LEAVE);
    await fireEvent.press(save());
    await waitFor(() => expect(reads).toBe(2));
    await waitFor(() => expect(save()).toBeEnabled());
    await fireEvent.press(await every());
    await fireEvent.press(save());
    await screen.findByRole('button', { name: 'Save anyway' });
    const sent = mockCalls.length;
    await act(async () => {
      release(ok({ ...driverPage, edit_seq: 5, seats_total: 4, seats_left: 3 }));
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeNull();
    expect(await refusal()).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: /^Only / })).toBeChecked();
    expect(mockCalls).toHaveLength(sent);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it.each([
    ['a late', '2026-12-16T06:20:00.000Z'],
    ['an on-time', '2026-12-16T06:05:00.000Z'],
  ])('a newer trip read while %s quote is on its way sends nothing', async (_name, arrival) => {
    const LEAVE = '2026-12-16T05:45:00.000Z';
    let reads = 0;
    let quotes = 0;
    let readAgain: (answer: Answer) => void = () => undefined;
    let answerQuote: (answer: Answer) => void = () => undefined;
    mockRespond = (call) => {
      if (call.name === 'get_trip') {
        reads += 1;
        if (reads === 1) return Promise.resolve(ok(driverPage));
        return new Promise<Answer>((resolve) => {
          readAgain = resolve;
        });
      }
      if (call.name !== 'trip-quote') return Promise.resolve(raised('version_conflict', 409));
      quotes += 1;
      if (quotes === 1) return Promise.resolve(editQuote(LEAVE, '2026-12-16T06:05:00.000Z'));
      return new Promise<Answer>((resolve) => {
        answerQuote = resolve;
      });
    };
    await renderWithI18n(<EditTripRoute />);
    await every();
    await pick('Leave at', 'trip.edit.leave-at', LEAVE);
    await fireEvent.press(save());
    await waitFor(() => expect(reads).toBe(2));
    await waitFor(() => expect(save()).toBeEnabled());
    await fireEvent.press(await every());
    await fireEvent.press(save());
    await waitFor(() => expect(quotes).toBe(2));
    const sent = mockCalls.length;
    await act(async () => {
      readAgain(ok({ ...driverPage, edit_seq: 5, seats_total: 4, seats_left: 3 }));
      await Promise.resolve();
    });
    await act(async () => {
      answerQuote(editQuote(LEAVE, arrival));
      await Promise.resolve();
    });
    expect(await refusal()).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeNull();
    expect(mockCalls).toHaveLength(sent);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('a newer trip puts the choice back on this day alone, also after a lost answer', async () => {
    let reads = 0;
    let updates = 0;
    mockRespond = (call) => {
      if (call.name === 'get_trip') {
        reads += 1;
        return Promise.resolve(ok({ ...driverPage, edit_seq: 3 + reads }));
      }
      if (call.name !== 'update_trip') return Promise.resolve(updated);
      updates += 1;
      return Promise.resolve(
        updates === 1
          ? { data: null, error: { message: 'TypeError: Network request failed' }, status: 0 }
          : raised('version_conflict', 409),
      );
    };
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    await refusal();
    await fireEvent.press(await every());
    await fireEvent.press(save());
    await waitFor(() => expect(reads).toBe(2));
    await waitFor(() => expect(screen.getByRole('radio', { name: /^Only / })).toBeChecked());
    expect(save()).toBeDisabled();
  });

  const NET = { data: null, error: { message: 'TypeError: Network request failed' }, status: 0 };

  it('every week: a lost series answer says so, and putting the value back can still be saved', async () => {
    let writes = 0;
    mockRespond = (call) => {
      if (call.name === 'get_trip') return Promise.resolve(ok(driverPage));
      writes += 1;
      return Promise.resolve(writes === 1 ? NET : updated);
    };
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    expect(
      await screen.findByText(/could not tell if the weekly change was saved/),
    ).toBeOnTheScreen();
    // The server may hold 4: going back to 3 must still be sendable.
    await fireEvent.press(screen.getByRole('button', { name: 'One seat fewer' }));
    await waitFor(() => expect(save()).toBeEnabled());
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(names()).toEqual(['get_trip', 'update_trip_series', 'update_trip_series']);
    expect(mockCalls[2]?.args.p_patch).toEqual({ seats_total: 3 });
  });

  it('every week: a trip read again reads the weekly trip again before anything counts as saved', async () => {
    let reads = 0;
    mockRespond = byName({
      get_trip: () => ok({ ...driverPage, edit_seq: reads++ === 0 ? 4 : 5 }),
      update_trip: () => {
        // Another phone changed every week to 2 seats: this one only finds out from the refusal.
        mockSeries = { ...series, seats_total: 2, edit_seq: 8 };
        return raised('version_conflict', 409);
      },
      update_trip_series: () => updated,
    });
    await renderWithI18n(<EditTripRoute />);
    await every();
    await changeSeats();
    await fireEvent.press(save());
    await waitFor(() => expect(names().filter((name) => name === 'get_trip')).toHaveLength(2));
    await fireEvent.press(await every());
    await fireEvent.press(screen.getByRole('button', { name: 'One seat fewer' }));
    await changeSeats();
    await waitFor(() => expect(save()).toBeEnabled());
    await fireEvent.press(save());
    await waitFor(() => expect(names()).toContain('update_trip_series'));
    const sent = mockCalls.find((call) => call.name === 'update_trip_series');
    expect(sent?.args).toMatchObject({ p_expected_edit_seq: 8, p_patch: { seats_total: 3 } });
  });

  it('every week: the weeks saved are said even when the trip cannot be read again', async () => {
    let reads = 0;
    mockRespond = (call) => {
      if (call.name === 'get_trip') return Promise.resolve(reads++ === 0 ? ok(driverPage) : NET);
      if (call.name === 'update_trip') return Promise.resolve(raised('version_conflict', 409));
      return Promise.resolve(updated);
    };
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    expect(
      await screen.findByText(/^Saved for the coming weeks, but not for this day/),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/latest version/)).toBeNull();
  });

  it('every week: the weeks saved are said when the trip can no longer be edited', async () => {
    let reads = 0;
    mockRespond = byName({
      get_trip: () => ok(reads++ === 0 ? driverPage : { ...driverPage, status: 'cancelled' }),
      update_trip: () => raised('invalid_state', 409),
      update_trip_series: () => updated,
    });
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    expect(await screen.findByTestId('trip.edit.unavailable')).toBeOnTheScreen();
    expect(screen.getByText(/^Saved for the coming weeks, but not for this day/)).toBeOnTheScreen();
  });

  it('every week: a series read that was out before the save does not undo it', async () => {
    let reads = 0;
    let refusals = 0;
    mockRespond = byName({
      get_trip: () => ok({ ...driverPage, edit_seq: reads++ === 0 ? 4 : 5 }),
      update_trip: () => raised(refusals++ === 0 ? 'version_conflict' : 'rate_limited', 429),
      update_trip_series: () => updated,
    });
    await renderWithI18n(<EditTripRoute />);
    await every();
    let release: () => void = () => undefined;
    mockSeriesHeld = new Promise<void>((resolve) => {
      release = resolve;
    });
    await changeSeats();
    await fireEvent.press(save());
    await waitFor(() => expect(names().filter((name) => name === 'get_trip')).toHaveLength(2));
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    await waitFor(() => expect(names().filter((name) => name === 'update_trip')).toHaveLength(2));
    // The held read answers now, still with the 3 seats of before the save.
    await act(async () => {
      release();
      await mockSeriesHeld;
    });
    mockSeriesHeld = null;
    await fireEvent.press(await every());
    await fireEvent.press(screen.getByRole('button', { name: 'One seat fewer' }));
    await waitFor(() => expect(save()).toBeEnabled());
    await fireEvent.press(save());
    await waitFor(() =>
      expect(names().filter((name) => name === 'update_trip_series')).toHaveLength(2),
    );
    const sent = mockCalls.filter((call) => call.name === 'update_trip_series');
    expect(sent[1]?.args).toMatchObject({ p_expected_edit_seq: 8, p_patch: { seats_total: 3 } });
  });

  it('every week: says nobody is told when only the weekly trip changes', async () => {
    mockRespond = byName({
      get_trip: () => ok({ ...driverPage, seats_left: driverPage.seats_total - 1 }),
      update_trip: () => saved,
      update_trip_series: () => updated,
    });
    mockSeries = { ...series, seats_total: 2 };
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await waitFor(() => expect(save()).toBeEnabled());
    expect(screen.queryByText(/will be told/)).toBeNull();
    await changeSeats();
    expect(screen.getByText(/will be told/)).toBeOnTheScreen();
  });

  it('keeps the two choices 48 dp apart when they wrap', async () => {
    await renderWithI18n(<EditTripRoute />);
    await every();
    expect(screen.getByTestId('trip.edit.scopes')).toHaveStyle({ rowGap: 16 });
  });

  it('every week: a lost answer for this day does not say it was not saved', async () => {
    mockRespond = (call) => {
      if (call.name === 'get_trip') return Promise.resolve(ok(driverPage));
      return Promise.resolve(call.name === 'update_trip' ? NET : updated);
    };
    await renderWithI18n(<EditTripRoute />);
    await fireEvent.press(await every());
    await changeSeats();
    await fireEvent.press(save());
    expect(await screen.findByText(/could not tell if this day was saved/)).toBeOnTheScreen();
    expect(screen.queryByText(/but not for this day/)).toBeNull();
  });

  it('offers no choice on a one-off trip or an ended series', async () => {
    mockSeries = { ...series, status: 'ended' };
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    expect(screen.queryByRole('radio', { name: 'Every Wednesday' })).toBeNull();
  });
});

// The server takes a departure and a promise from 05:00 to 22:59 Beirut only (03 DL-6): said at the field.
describe('EditTripRoute and the local time window', () => {
  const outside = 'Choose a time from 05:00 to 22:59.';

  it.each([
    ['the departure', () => pickLeave('2026-12-16T21:30:00.000Z')], // 23:30
    ['the departure, early', () => pickLeave('2026-12-16T02:59:00.000Z')], // 04:59
    ['the promise', () => pickArrive('2026-12-16T21:00:00.000Z')], // 23:00
  ])('keeps Save off and says the window for %s', async (_, choose) => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await choose();
    expect(screen.getByText(outside)).toBeOnTheScreen();
    expect(save()).toBeDisabled();
    expect(names()).toEqual(['get_trip']);
  });

  it('takes the last minute of the window', async () => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
    await pickArrive('2026-12-16T20:59:00.000Z'); // 22:59
    expect(screen.queryByText(outside)).toBeNull();
    expect(save()).toBeEnabled();
  });
});

describe("EditTripRoute, the ride's car (X1)", () => {
  const car = (id: string, model: string) => ({
    id,
    make: 'Zephyrine',
    model,
    category: 'compact',
    colour: 'grey',
    isDefault: false,
  });
  const ONE = 'c5700000-0000-4000-8000-000000000001';
  const TWO = 'c5700000-0000-4000-8000-000000000002';
  const radio = (model: string) => screen.getByRole('radio', { name: `Zephyrine ${model} · Grey` });
  const open = async () => {
    await renderWithI18n(<EditTripRoute />);
    await screen.findByRole('header', { name: 'Edit trip' });
  };

  beforeEach(() => {
    mockFlag = 'on';
    mockTripCar = ONE;
    mockCars = { status: 'ready', cars: [car(ONE, 'Arc'), car(TWO, 'Bow')] };
  });

  it("shows the driver's cars with the ride's one checked, and sends another one chosen", async () => {
    await open();
    await waitFor(() => expect(radio('Arc')).toBeChecked());
    expect(radio('Bow')).not.toBeChecked();
    expect(save()).toBeDisabled();
    await fireEvent.press(radio('Bow'));
    expect(radio('Bow')).toBeChecked();
    await fireEvent.press(save());
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockCalls.find((c) => c.name === 'update_trip')?.args.p_patch).toEqual({
      vehicle_id: TWO,
    });
  });

  it('has nothing to save once the car is chosen back', async () => {
    await open();
    await waitFor(() => expect(radio('Arc')).toBeChecked());
    await fireEvent.press(radio('Bow'));
    await fireEvent.press(radio('Arc'));
    expect(save()).toBeDisabled();
  });

  it('shows no car while the extra is off, or for a driver without one', async () => {
    mockFlag = 'off';
    await open();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(mockCarReads).toBe(0);
    await screen.unmount();
    mockFlag = 'on';
    mockCars = { status: 'ready', cars: [] };
    await open();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText('Car')).toBeNull();
  });

  it('reads the car again with the trip, so a car changed elsewhere is the one checked', async () => {
    await open();
    await waitFor(() => expect(radio('Arc')).toBeChecked());
    mockTripCar = TWO;
    mockRespond = byName({
      get_trip: () => ok({ ...driverPage, edit_seq: 5 }),
      update_trip: () => raised('version_conflict', 409),
    });
    await fireEvent.changeText(note(), 'Blue car now.');
    await fireEvent.press(save());
    await waitFor(() => expect(radio('Bow')).toBeChecked());
    expect(save()).toBeDisabled();
  });

  describe('on every week', () => {
    const series = {
      id: '2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d',
      weekdays: [3],
      status: 'active',
      edit_seq: 7,
      local_departure_time: '07:30:00',
      local_latest_arrival_time: '08:10:00',
      seats_total: 3,
      notes: 'Grey car.',
      vehicle_id: TWO,
    };
    beforeEach(() => {
      mockSeries = series;
      mockRespond = byName({
        get_trip: () => ok(driverPage),
        update_trip: () => saved,
        update_trip_series: () => ok({ series_id: series.id, edit_seq: 8, made_trip_ids: [TRIP] }),
      });
    });
    afterEach(() => {
      mockSeries = null;
    });
    const chooseWeeks = async () => {
      await open();
      await fireEvent.press(await screen.findByRole('radio', { name: 'Every Wednesday' }));
      await fireEvent.press(screen.getByRole('button', { name: 'One seat more' }));
    };
    const sent = () => mockCalls.find((c) => c.name === 'update_trip_series')?.args.p_patch;

    it('gives the weeks the car shown, and says the car goes with them', async () => {
      await chooseWeeks();
      await waitFor(() => expect(radio('Arc')).toBeChecked());
      expect(screen.getByText(/take the times, seats, note and car shown here/)).toBeOnTheScreen();
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalled());
      expect(sent()).toEqual({ seats_total: 4, vehicle_id: ONE });
    });

    it('does not promise a car for a ride that has none chosen', async () => {
      mockTripCar = null;
      await chooseWeeks();
      await screen.findByRole('radio', { name: 'Zephyrine Arc · Grey' });
      expect(screen.queryByText(/note and car shown here/)).toBeNull();
    });

    it("leaves the weeks' car alone while the cars are not on screen", async () => {
      mockCars = { status: 'error' };
      await chooseWeeks();
      expect(screen.queryByText(/note and car shown here/)).toBeNull();
      await fireEvent.press(save());
      await waitFor(() => expect(mockBack).toHaveBeenCalled());
      expect(sent()).toEqual({ seats_total: 4 });
    });
  });
});
