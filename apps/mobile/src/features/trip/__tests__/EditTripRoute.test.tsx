// M30 for one trip (05 M30, S0-111; B36 part 4c): the driver's Edit trip page reads get_trip and edits the seats
// (never below the seats booked) and the note; the departure, the promise and the start are shown, not edited,
// until trip-quote's `edit` mode exists. "{{n}} passengers will be told and can cancel for free." shows when
// someone has a seat. Save changes sends only what changed, with the edit_seq the driver saw and no quote, then
// goes back to the trip; it cannot run before something changed. Another edit since (version_conflict) reads the
// trip again and shows it (05 S-STALE); another refusal shows its sentence. A trip that is not the caller's to
// edit says so. The Supabase client is a fake that answers as postgrest-js does. Queried by role and name.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { EditTripRoute } from '../screens/EditTripRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
const mockBack = jest.fn();
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
let mockKeys = 0;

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
const seats = () => screen.getByRole('adjustable', { name: 'Seats' });
const note = () => screen.getByLabelText('Note for passengers (optional)');

beforeEach(() => {
  mockCalls.length = 0;
  mockKeys = 0;
  mockBack.mockClear();
  mockParams = { tripId: TRIP };
  mockRespond = byName({ get_trip: () => ok(driverPage), update_trip: () => saved });
});

describe('EditTripRoute (M30)', () => {
  it('titles the page and shows the seats, the note, and the time and start as they are', async () => {
    await renderWithI18n(<EditTripRoute />);
    expect(await screen.findByRole('header', { name: 'Edit trip' })).toBeOnTheScreen();
    expect(seats()).toHaveAccessibilityValue({ min: 1, max: 4, now: 3, text: '3 seats' });
    expect(note()).toHaveDisplayValue('Grey car.');
    const texts = visibleTexts();
    expect(texts).toEqual(
      expect.arrayContaining(['Leave at', 'At CST by', 'Start', 'Jounieh, Kaslik']),
    );
    expect(texts.some((text) => /^\d\d:\d\d$/.test(text))).toBe(true);
    // Shown only: no control edits the time or the start yet.
    expect(screen.queryByRole('button', { name: /Leave at|At CST by|Start/ })).toBeNull();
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
    expect(mockCalls.map((c) => c.name)).toEqual(['get_trip', 'update_trip']);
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
});
