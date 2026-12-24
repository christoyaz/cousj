// The read behind a cancelled seat's page (DS-09; B36): the member's own Trips rows over the two ranges M12 reads.
// Only a seat the driver cancelled, with a driver the member may see, counts; everything else is "none", so the
// page keeps "no longer available". Switched off, it makes no call.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { RETRY_AFTER_MS } from '../../../lib/retry-read';
import { useCancelledSeat } from '../useCancelledSeat';

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const OTHER = '2b9e8d7c-6a5f-4e3d-8c1b-0a9f8e7d6c5b';
const NOW = new Date('2026-12-24T09:00:00Z');

type Call = { name: string; args: { p_from: string; p_to: string; p_role: string } };
const mockCalls: Call[] = [];
let mockRows: unknown[] = [];
let mockFail: 'none' | 'reject' | 'error' = 'none';
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Call['args']) => ({
      abortSignal: () => {
        mockCalls.push({ name, args });
        if (mockFail === 'reject') return Promise.reject(new Error('offline'));
        if (mockFail === 'error') {
          return Promise.resolve({
            data: null,
            error: { message: 'x', code: 'XX000' },
            status: 500,
          });
        }
        const from = Date.parse(args.p_from);
        const to = Date.parse(args.p_to);
        const data = mockRows.filter((r) => {
          const at = Date.parse((r as { departs_at: string }).departs_at);
          return at >= from && at < to;
        });
        return Promise.resolve({ data, error: null, status: 200 });
      },
    }),
  }),
}));

const row = (over: Record<string, unknown> = {}) => ({
  trip_id: TRIP,
  departs_at: '2026-12-28T05:25:00Z',
  latest_arrival_at: '2026-12-28T05:55:00Z',
  direction: 'to_campus',
  campus: { id: 'c1c1c1c1-0000-4000-8000-000000000001', code: 'CST', short_name: 'CST Mar Roukoz' },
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

async function settled(tripId = TRIP, enabled = true) {
  const hook = await renderHook(
    (props: { id: string; on: boolean }) => useCancelledSeat(props.id, NOW, props.on),
    { initialProps: { id: tripId, on: enabled } },
  );
  return hook;
}

beforeEach(() => {
  mockCalls.length = 0;
  mockRows = [];
  mockFail = 'none';
});

describe('useCancelledSeat', () => {
  it("finds the seat the driver cancelled, reading the member's own seats over two ranges", async () => {
    mockRows = [row()];
    const hook = await settled();
    await waitFor(() => expect(hook.result.current.status).toBe('cancelled'));
    expect(mockCalls.map((c) => [c.name, c.args.p_role])).toEqual([
      ['list_my_trips', 'riding'],
      ['list_my_trips', 'riding'],
    ]);
  });

  it('finds a trip that has already left (the past range)', async () => {
    mockRows = [
      row({ departs_at: '2026-12-20T05:25:00Z', latest_arrival_at: '2026-12-20T05:55:00Z' }),
    ];
    const hook = await settled();
    await waitFor(() => expect(hook.result.current.status).toBe('cancelled'));
  });

  it.each([
    ['a seat the member cancelled', { status: 'cancelled_by_passenger', cancel_reason_code: null }],
    ['a seat still confirmed', { status: 'confirmed', trip_status: 'scheduled' }],
    ['a driver the member may not see', { driver: null }],
    ['a trip no row names', { trip_id: OTHER }],
  ])('says none for %s', async (_name, over) => {
    mockRows = [row(over)];
    const hook = await settled();
    await waitFor(() => expect(hook.result.current.status).toBe('none'));
  });

  it.each([
    ['an answer that is an error', 'error'] as const,
    ['a read that cannot be sent', 'reject'] as const,
  ])('says none for %s', async (_name, failure) => {
    mockFail = failure;
    const hook = await settled();
    await waitFor(() => expect(hook.result.current.status).toBe('none'));
  });

  it("does not show one trip's answer for another", async () => {
    mockRows = [row(), row({ trip_id: OTHER, status: 'cancelled_by_passenger' })];
    const hook = await settled();
    await waitFor(() => expect(hook.result.current.status).toBe('cancelled'));
    await act(async () => {
      await hook.rerender({ id: OTHER, on: true });
      await Promise.resolve();
    });
    expect(hook.result.current.status).not.toBe('cancelled');
    await waitFor(() => expect(hook.result.current.status).toBe('none'));
  });

  it('makes no call while it is switched off, and is "none" for the page that waits on nothing', async () => {
    mockRows = [row()];
    const hook = await settled(TRIP, false);
    expect(mockCalls).toHaveLength(0);
    expect(hook.result.current.status).toBe('none');
  });

  it('reads again after a failure, and finds the seat when the second read answers', async () => {
    jest.useFakeTimers();
    try {
      mockFail = 'reject';
      const hook = await settled();
      await waitFor(() => expect(hook.result.current.status).toBe('none'));
      expect(mockCalls).toHaveLength(2);
      mockFail = 'none';
      mockRows = [row()];
      await act(async () => {
        jest.advanceTimersByTime(RETRY_AFTER_MS);
        await Promise.resolve();
      });
      await waitFor(() => expect(hook.result.current.status).toBe('cancelled'));
      expect(mockCalls).toHaveLength(4);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not read again when the rows simply name no such seat', async () => {
    jest.useFakeTimers();
    try {
      mockRows = [row({ trip_id: OTHER })];
      const hook = await settled();
      await waitFor(() => expect(hook.result.current.status).toBe('none'));
      await act(async () => {
        jest.advanceTimersByTime(RETRY_AFTER_MS * 5);
        await Promise.resolve();
      });
      expect(mockCalls).toHaveLength(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
