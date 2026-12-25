// useRideRequests tells the tab bar how many cards wait in To answer (05 §3.3), so the Requests badge falls
// the moment the member answers the last one, without waiting for the shell's next read.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { getTabCounts, resetTabCounts } from '../../../lib/tab-count-store';
import { useRideRequests } from '../requests-queries';

const mockList = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listRideRequests: (...args: unknown[]) => mockList(...args) as unknown,
  listMyPassengerRequests: () => Promise.resolve({ data: [], error: null }),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));

const row = (id: string, otherMember: unknown) => ({
  id,
  kind: 'request',
  status: 'pending',
  role: 'driver',
  createdAt: '2026-12-17T03:00:00+00:00',
  expiresAt: '2026-12-18T03:00:00+00:00',
  decidedAt: null,
  closedReason: null,
  note: null,
  pickupLabel: 'Jal el Dib',
  otherMember,
  trip: {
    id: 't',
    status: 'scheduled',
    direction: 'to_campus',
    campus: { id: 'c', code: 'CST', shortName: 'CST' },
    departureAt: '2026-12-18T05:20:00+00:00',
    latestArrivalAt: '2026-12-18T06:30:00+00:00',
    seatsLeft: 2,
    routeVersion: 1,
    editSeq: 0,
  },
});
const maya = { id: 'a1', firstName: 'Maya', lastName: 'Khoury', verified: true };

beforeEach(() => {
  resetTabCounts();
  mockList.mockImplementation((_client: unknown, box: string) =>
    Promise.resolve({
      data: box === 'to_answer' ? [row('r1', maya), row('r2', maya), row('r3', null)] : [],
      error: null,
    }),
  );
});

describe('useRideRequests: the Requests badge', () => {
  it('publishes the cards in To answer once the three boxes are read', async () => {
    const { result } = await renderHook(() => useRideRequests());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    expect(getTabCounts().requests).toBe(2);
  });

  it('publishes the new count after a refetch', async () => {
    const { result } = await renderHook(() => useRideRequests());
    await waitFor(() => expect(getTabCounts().requests).toBe(2));
    mockList.mockImplementation(() => Promise.resolve({ data: [], error: null }));
    await act(() => {
      result.current.refetch();
    });
    await waitFor(() => expect(getTabCounts().requests).toBe(0));
  });

  it('leaves the count alone when the read fails', async () => {
    mockList.mockImplementation(() =>
      Promise.resolve({ data: null, error: { code: 'network', params: {} } }),
    );
    const { result } = await renderHook(() => useRideRequests());
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    expect(getTabCounts().requests).toBe(0);
  });
});
