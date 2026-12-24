// A seat the driver cancelled (05 M26's state strip "Cancelled by the driver: car problem"; DS-09; B36): get_trip
// refuses a passenger once the seat is cancelled (02 §5.3), so the page reads the member's own Trips row for the
// trip (list_my_trips, the same read as M12, which names the driver, the day and the shown reason) and says why.
// A seat the member cancelled, or a trip no row knows, stays "no longer available". The server is faked as
// postgrest-js answers; queried by role and name.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { CancelledSeatPage } from '../screens/CancelledSeatPage';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const OTHER = '2b9e8d7c-6a5f-4e3d-8c1b-0a9f8e7d6c5b';

type Call = { name: string; args: { p_from: string; p_to: string; p_role: string } };
const mockCalls: Call[] = [];
let mockRows: unknown[] = [];
let mockFail = false;
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Call['args']) => ({
      abortSignal: () => {
        mockCalls.push({ name, args });
        if (mockFail) return Promise.reject(new Error('offline'));
        // Each range answers the rows of its own span, as the server does.
        const from = Date.parse(args.p_from);
        const to = Date.parse(args.p_to);
        const data = mockRows.filter((row) => {
          const at = Date.parse((row as { departs_at: string }).departs_at);
          return at >= from && at < to;
        });
        return Promise.resolve({ data, error: null, status: 200 });
      },
    }),
  }),
}));

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: mockReplace }),
  useFocusEffect: jest.fn(),
}));

// A Monday 28 Dec 2026 at 07:25 Beirut (UTC+2), a few days after the test's own "now".
const DEPARTS = '2026-12-28T05:25:00Z';
const row = (over: Record<string, unknown> = {}) => ({
  trip_id: TRIP,
  departs_at: DEPARTS,
  latest_arrival_at: '2026-12-28T05:55:00Z',
  direction: 'to_campus',
  campus: { id: 'c-1', code: 'CST', short_name: 'CST Mar Roukoz' },
  trip_status: 'cancelled',
  weekly: false,
  side: 'riding',
  booking_id: 'b1b1b1b1-0000-4000-8000-000000000001',
  status: 'cancelled_by_driver',
  changed: false,
  driver: {
    id: 'd1d1d1d1-0000-4000-8000-000000000001',
    first_name: 'Karim',
    last_name: 'Haddad',
    verified: true,
  },
  pickup_eta_at: null,
  promised_pickup_at: null,
  cancel_reason_code: 'car_problem',
  ...over,
});

const fallback = <Text testID="trip.unavailable">This trip is no longer available.</Text>;
const NOW = new Date('2026-12-24T09:00:00Z');

async function open(tripId = TRIP) {
  await renderWithI18n(<CancelledSeatPage tripId={tripId} fallback={fallback} now={NOW} />);
}

beforeEach(() => {
  mockCalls.length = 0;
  mockRows = [];
  mockFail = false;
  mockReplace.mockClear();
});

describe('CancelledSeatPage', () => {
  it('says the driver cancelled and why, with the driver, the day and the campus', async () => {
    mockRows = [row()];
    await open();
    expect(await screen.findByText('Cancelled by driver: car problem')).toBeOnTheScreen();
    expect(
      screen.getByText('Karim Haddad cancelled the trip to CST Mar Roukoz on Mon 28 Dec at 07:25.'),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('trip.unavailable')).toBeNull();
  });

  it("reads only the member's own seats, over the two ranges the Trips tab reads", async () => {
    mockRows = [row()];
    await open();
    await screen.findByText('Cancelled by driver: car problem');
    expect(mockCalls.map((c) => [c.name, c.args.p_role])).toEqual([
      ['list_my_trips', 'riding'],
      ['list_my_trips', 'riding'],
    ]);
  });

  it('says only "Cancelled by driver" when no reason is shown (Other says nothing)', async () => {
    mockRows = [row({ cancel_reason_code: 'member_choice' })];
    await open();
    expect(await screen.findByText('Cancelled by driver')).toBeOnTheScreen();
    expect(
      screen.getByText('Karim Haddad cancelled the trip to CST Mar Roukoz on Mon 28 Dec at 07:25.'),
    ).toBeOnTheScreen();
  });

  it('says "from" for a trip that left a campus', async () => {
    mockRows = [row({ direction: 'from_campus', latest_arrival_at: null })];
    await open();
    expect(
      await screen.findByText(
        'Karim Haddad cancelled the trip from CST Mar Roukoz on Mon 28 Dec at 07:25.',
      ),
    ).toBeOnTheScreen();
  });

  it('offers the way back to My trips', async () => {
    mockRows = [row()];
    await open();
    await fireEvent.press(await screen.findByRole('button', { name: 'Back to my trips' }));
    expect(mockReplace).toHaveBeenCalledWith('/trips');
  });

  it('keeps "no longer available" for a seat the member cancelled', async () => {
    mockRows = [row({ status: 'cancelled_by_passenger', cancel_reason_code: null })];
    await open();
    expect(await screen.findByTestId('trip.unavailable')).toBeOnTheScreen();
    expect(screen.queryByText(/cancelled the trip/)).toBeNull();
  });

  it('keeps "no longer available" for a trip no row of the member names', async () => {
    mockRows = [row({ trip_id: OTHER })];
    await open();
    expect(await screen.findByTestId('trip.unavailable')).toBeOnTheScreen();
  });

  it('keeps "no longer available" when the read gets no answer', async () => {
    mockFail = true;
    await open();
    await waitFor(() => expect(screen.getByTestId('trip.unavailable')).toBeOnTheScreen());
  });

  it('shows nothing of the fallback while the read is out', async () => {
    mockRows = [row()];
    await renderWithI18n(<CancelledSeatPage tripId={TRIP} fallback={fallback} now={NOW} />);
    expect(screen.queryByTestId('trip.unavailable')).toBeNull();
    await act(async () => {
      await Promise.resolve();
    });
  });
});
