// M40's way to M48 (05 M40; B75): once the trip is over the wrap-up offers "Rate <full name>" for each ride of this
// trip still to rate, and nothing when there is none (features.ratings off).
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { renderWithI18n } from '../../../test/render';
import { WrapUpHost, type WrapUpHostProps } from '../screens/WrapUpHost';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';

const mockRpc = jest.fn();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => ({ abortSignal: () => Promise.resolve(mockRpc(name)) }),
  }),
}));

const ok = (data: unknown) => ({ data, error: null, status: 200 });
const ride = (tripId: string) => ({
  booking_id: BOOKING,
  trip_id: tripId,
  ratee_role: 'driver',
  other: {
    user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
    first_name: 'Karim',
    last_name: 'Haddad',
    verified: true,
  },
  direction: 'to_campus',
  campus_code: 'CST',
  departure_at: '2026-12-21T05:30:00+00:00',
});
const answer = (rides: unknown[]) =>
  mockRpc.mockImplementation((name: string) =>
    name === 'list_pending_ratings'
      ? ok(rides)
      : ok({ trip_id: TRIP, trip_status: 'arrived', arrived_at: null, bookings: [] }),
  );

const host = (onRate: (bookingId: string) => void, props: Partial<WrapUpHostProps> = {}) => (
  <WrapUpHost
    tripId={TRIP}
    status="arrived"
    viewer="passenger"
    direction="to_campus"
    campus="CST"
    closed={false}
    onDone={jest.fn()}
    onRate={onRate}
    {...props}
  />
);
const render = (onRate: (bookingId: string) => void, props: Partial<WrapUpHostProps> = {}) =>
  renderWithI18n(host(onRate, props));

beforeEach(() => jest.clearAllMocks());

describe('the wrap-up offers to rate', () => {
  it('offers the ride of this trip by the full name', async () => {
    answer([ride(TRIP)]);
    const onRate = jest.fn();
    await render(onRate);
    await fireEvent.press(await screen.findByRole('button', { name: 'Rate Karim Haddad' }));
    expect(onRate).toHaveBeenCalledWith(BOOKING);
  });

  it('offers nothing for another trip’s ride', async () => {
    answer([ride('5a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e')]);
    await render(jest.fn());
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('list_pending_ratings'));
    await screen.findByRole('button', { name: 'Done' });
    expect(screen.queryByRole('button', { name: /^Rate / })).toBeNull();
  });

  it.each([
    ['a trip interrupted after the seat completed', 'cancelled', false],
    ['a seat completed while the trip still runs', 'in_progress', true],
  ])('offers it on %s', async (_case, status, early) => {
    answer([ride(TRIP)]);
    await render(jest.fn(), { status, early, completedSeat: true });
    expect(await screen.findByRole('button', { name: 'Rate Karim Haddad' })).toBeOnTheScreen();
  });

  it('reads the rides again when the trip’s status changes', async () => {
    answer([]);
    let arrive = (): void => {};
    function Trip() {
      const [status, setStatus] = useState('in_progress');
      arrive = () => setStatus('arrived');
      return host(jest.fn(), { status, early: true, completedSeat: true });
    }
    await renderWithI18n(<Trip />);
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('list_pending_ratings'));
    answer([ride(TRIP)]);
    await act(() => Promise.resolve(arrive()));
    expect(await screen.findByRole('button', { name: 'Rate Karim Haddad' })).toBeOnTheScreen();
  });
});
