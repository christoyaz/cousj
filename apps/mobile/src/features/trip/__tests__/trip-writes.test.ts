// The driver's trip writes and the cancel terms as hooks (B36 part 4c; 05 M30, M31): useCancelTerms reads
// get_cancel_terms for the trip each time the sheet opens (never local terms), useUpdateTrip sends update_trip
// with the edit_seq the driver saw, useCancelTrip sends cancel_trip with the reason and the late
// acknowledgement, each under 05 §4.4's 10 s. A write keeps one idempotency key per thing asked: a retry after
// an error sends the same key (03 §4.5), a success or another ask starts a new one. A page left while a call
// runs aborts it.
import { act, renderHook } from '@testing-library/react-native';
import {
  useBookingCancelTerms,
  useCancelBooking,
  useCancelTerms,
  useCancelTrip,
  useRemovePassenger,
  useUpdateTrip,
  useWeeklySeat,
} from '../trip-writes';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };
const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer> = () => Promise.reject(new Error('unset'));
let mockKeys = 0;

jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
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

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const KEY_1 = '00000001-0000-4000-8000-000000000000';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const KEY_2 = '00000002-0000-4000-8000-000000000000';
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const refused = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: '{}' },
  status,
});
const lateTerms = {
  free: false,
  reason: 'late',
  counts_as_late: true,
  fee_minor: null,
  reason_required: true,
  passengers_affected: 2,
};

beforeEach(() => {
  mockCalls.length = 0;
  mockKeys = 0;
});

describe('useCancelTerms', () => {
  it("reads the trip's terms from the server only once the sheet opens", async () => {
    mockRespond = () => Promise.resolve(ok(lateTerms));
    const { result, rerender } = await renderHook(
      ({ open }: { open: boolean }) => useCancelTerms(TRIP, open),
      { initialProps: { open: false } },
    );
    expect(mockCalls).toHaveLength(0);
    await rerender({ open: true });
    expect(mockCalls).toEqual([
      expect.objectContaining({
        name: 'get_cancel_terms',
        args: { p_trip_id: TRIP, p_scope: 'occurrence' },
      }),
    ]);
    expect(result.current.query).toEqual({
      status: 'ready',
      terms: {
        free: false,
        reason: 'late',
        countsAsLate: true,
        feeMinor: null,
        reasonRequired: true,
        passengersAffected: 2,
      },
    });
  });

  it('reads them again each time the sheet opens, loading meanwhile', async () => {
    mockRespond = () => Promise.resolve(ok(lateTerms));
    const { result, rerender } = await renderHook(
      ({ open }: { open: boolean }) => useCancelTerms(TRIP, open),
      { initialProps: { open: true } },
    );
    await rerender({ open: false });
    let release: (answer: Answer) => void = () => undefined;
    mockRespond = () => new Promise((resolve) => (release = resolve));
    await rerender({ open: true });
    expect(result.current.query).toEqual({ status: 'loading' });
    await act(async () => {
      release(ok({ ...lateTerms, reason_required: false }));
      await Promise.resolve();
    });
    expect(mockCalls).toHaveLength(2);
    expect(result.current.query).toMatchObject({
      status: 'ready',
      terms: { reasonRequired: false },
    });
  });

  it('answers a failure, and reads again on refetch', async () => {
    mockRespond = () => Promise.resolve(refused('forbidden', 403));
    const { result } = await renderHook(() => useCancelTerms(TRIP, true));
    expect(result.current.query).toEqual({
      status: 'error',
      error: { code: 'forbidden', params: {} },
    });
    mockRespond = () => Promise.resolve(ok(lateTerms));
    await act(async () => {
      result.current.refetch();
      await Promise.resolve();
    });
    expect(mockCalls).toHaveLength(2);
    expect(result.current.query.status).toBe('ready');
  });

  it('aborts the read when the sheet closes', async () => {
    mockRespond = () => new Promise(() => undefined);
    const { rerender } = await renderHook(
      ({ open }: { open: boolean }) => useCancelTerms(TRIP, open),
      { initialProps: { open: true } },
    );
    await rerender({ open: false });
    expect(mockCalls[0]?.signal.aborted).toBe(true);
  });
});

describe('useUpdateTrip', () => {
  const input = {
    tripId: TRIP,
    expectedEditSeq: 1,
    patch: { seatsTotal: 3, notes: 'Grey car, by the gate.' },
  };

  it('sends the patch with the edit_seq seen, no quote, no late risk, and a key', async () => {
    mockRespond = () => Promise.resolve(ok({ trip_ids: [TRIP], edit_seq: 2, notified: 1 }));
    const { result } = await renderHook(() => useUpdateTrip());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.update(input);
    });
    expect(mockCalls[0]).toMatchObject({
      name: 'update_trip',
      args: {
        p_trip_id: TRIP,
        p_expected_edit_seq: 1,
        p_patch: { seats_total: 3, notes: 'Grey car, by the gate.' },
        p_scope: 'occurrence',
        p_ack_late_risk: false,
        p_client_request_id: KEY_1,
      },
    });
    expect(mockCalls[0]?.args).not.toHaveProperty('p_route_quote_id');
    expect(outcome).toEqual({ ok: true, editSeq: 2, notified: 1 });
  });

  it('answers version_conflict as an error, and a retry of the same edit keeps its key', async () => {
    mockRespond = () => Promise.resolve(refused('version_conflict', 409));
    const { result } = await renderHook(() => useUpdateTrip());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.update(input);
    });
    expect(outcome).toEqual({ ok: false, error: { code: 'version_conflict', params: {} } });
    await act(async () => {
      await result.current.update(input);
    });
    expect(mockCalls.map((c) => c.args.p_client_request_id)).toEqual([KEY_1, KEY_1]);
  });

  it('starts a new key for another edit, and after a success', async () => {
    mockRespond = () => Promise.resolve(refused('version_conflict', 409));
    const { result } = await renderHook(() => useUpdateTrip());
    await act(async () => {
      await result.current.update(input);
    });
    mockRespond = () => Promise.resolve(ok({ trip_ids: [TRIP], edit_seq: 3, notified: 0 }));
    await act(async () => {
      await result.current.update({ ...input, expectedEditSeq: 2 });
    });
    await act(async () => {
      await result.current.update({ ...input, expectedEditSeq: 2 });
    });
    expect(mockCalls.map((c) => c.args.p_client_request_id)).toEqual([
      KEY_1,
      KEY_2,
      expect.any(String),
    ]);
    expect(mockCalls[2]?.args.p_client_request_id).not.toBe(KEY_2);
  });

  it('sends nothing for a second tap while the first runs, and aborts when the page goes', async () => {
    mockRespond = () => new Promise(() => undefined);
    const { result, unmount } = await renderHook(() => useUpdateTrip());
    let second: unknown = 'unset';
    await act(async () => {
      void result.current.update(input);
      second = await result.current.update(input);
    });
    expect(second).toBeNull();
    expect(mockCalls).toHaveLength(1);
    expect(result.current.submitting).toBe(true);
    await unmount();
    expect(mockCalls[0]?.signal.aborted).toBe(true);
  });
});

describe('useCancelTrip', () => {
  it('sends the reason, its text and the late acknowledgement with a key', async () => {
    mockRespond = () =>
      Promise.resolve(ok({ cancelled_trip_ids: [TRIP], late: true, refunded_bookings: 2 }));
    const { result } = await renderHook(() => useCancelTrip());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.cancel({
        tripId: TRIP,
        reasonCode: 'car_problem',
        reasonText: '  Flat tyre.  ',
        ackLate: true,
      });
    });
    expect(mockCalls[0]).toMatchObject({
      name: 'cancel_trip',
      args: {
        p_trip_id: TRIP,
        p_scope: 'occurrence',
        p_reason_code: 'car_problem',
        p_reason_text: 'Flat tyre.',
        p_ack_late: true,
        p_client_request_id: KEY_1,
      },
    });
    expect(outcome).toEqual({ ok: true, late: true, refundedBookings: 2 });
  });

  it('sends no reason on a free cancel, and answers a refusal', async () => {
    mockRespond = () => Promise.resolve(refused('late_fee_not_acknowledged', 409));
    const { result } = await renderHook(() => useCancelTrip());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.cancel({
        tripId: TRIP,
        reasonCode: null,
        reasonText: '',
        ackLate: false,
      });
    });
    expect(mockCalls[0]?.args).not.toHaveProperty('p_reason_code');
    expect(mockCalls[0]?.args).not.toHaveProperty('p_reason_text');
    expect(outcome).toEqual({
      ok: false,
      error: { code: 'late_fee_not_acknowledged', params: {} },
    });
  });
});

describe('useBookingCancelTerms (M31, the passenger)', () => {
  it("reads the seat's terms by booking once the sheet opens", async () => {
    mockRespond = () =>
      Promise.resolve(ok({ ...lateTerms, reason_required: false, passengers_affected: null }));
    const { result, rerender } = await renderHook(
      ({ open }: { open: boolean }) => useBookingCancelTerms(BOOKING, open),
      { initialProps: { open: false } },
    );
    expect(mockCalls).toHaveLength(0);
    await rerender({ open: true });
    expect(mockCalls).toEqual([
      expect.objectContaining({
        name: 'get_cancel_terms',
        args: { p_booking_id: BOOKING, p_scope: 'occurrence' },
      }),
    ]);
    expect(result.current.query).toMatchObject({
      status: 'ready',
      terms: { countsAsLate: true, passengersAffected: null },
    });
  });

  it('answers a failure, and reads again on refetch', async () => {
    mockRespond = () => Promise.resolve(refused('forbidden', 403));
    const { result } = await renderHook(() => useBookingCancelTerms(BOOKING, true));
    expect(result.current.query).toEqual({
      status: 'error',
      error: { code: 'forbidden', params: {} },
    });
    mockRespond = () => Promise.resolve(ok(lateTerms));
    await act(async () => {
      result.current.refetch();
      await Promise.resolve();
    });
    expect(mockCalls).toHaveLength(2);
    expect(result.current.query.status).toBe('ready');
  });
});

describe('useCancelBooking', () => {
  it('sends the booking and the late acknowledgement with a key', async () => {
    mockRespond = () =>
      Promise.resolve(ok({ booking_id: BOOKING, status: 'cancelled_by_passenger', late: true }));
    const { result } = await renderHook(() => useCancelBooking());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.cancel({ bookingId: BOOKING, ackLate: true });
    });
    expect(mockCalls[0]).toMatchObject({
      name: 'cancel_booking',
      args: {
        p_booking_id: BOOKING,
        p_scope: 'occurrence',
        p_ack_late: true,
        p_client_request_id: KEY_1,
      },
    });
    expect(outcome).toEqual({ ok: true, late: true });
  });

  it('answers a refusal, and a retry of the same ask keeps its key', async () => {
    mockRespond = () => Promise.resolve(refused('late_fee_not_acknowledged', 409));
    const { result } = await renderHook(() => useCancelBooking());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.cancel({ bookingId: BOOKING, ackLate: false });
    });
    expect(outcome).toEqual({
      ok: false,
      error: { code: 'late_fee_not_acknowledged', params: {} },
    });
    await act(async () => {
      await result.current.cancel({ bookingId: BOOKING, ackLate: false });
    });
    expect(mockCalls.map((c) => c.args.p_client_request_id)).toEqual([KEY_1, KEY_1]);
  });

  it('answers an unreadable reply as unknown', async () => {
    mockRespond = () => Promise.reject(new Error('boom'));
    const { result } = await renderHook(() => useCancelBooking());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.cancel({ bookingId: BOOKING, ackLate: false });
    });
    expect(outcome).toEqual({ ok: false, error: { code: 'unknown', params: {} } });
  });
});

describe('useRemovePassenger', () => {
  const removed = { booking_id: BOOKING, status: 'cancelled_by_driver', late: true };
  const input = {
    bookingId: BOOKING,
    reasonCode: 'illness',
    reasonText: ' Flu ',
    ackLate: true,
  } as const;

  it('sends the booking, the trimmed reason and the late acknowledgement with a key', async () => {
    mockRespond = () => Promise.resolve(ok(removed));
    const { result } = await renderHook(() => useRemovePassenger());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.remove(input);
    });
    expect(mockCalls[0]).toMatchObject({
      name: 'remove_passenger',
      args: {
        p_booking_id: BOOKING,
        p_scope: 'occurrence',
        p_reason_code: 'illness',
        p_reason_text: 'Flu',
        p_ack_late: true,
        p_client_request_id: KEY_1,
      },
    });
    expect(outcome).toEqual({ ok: true, late: true });
  });

  it('sends no late acknowledgement for a removal that is not late', async () => {
    mockRespond = () => Promise.resolve(ok({ ...removed, late: false }));
    const { result } = await renderHook(() => useRemovePassenger());
    await act(async () => {
      await result.current.remove({ ...input, reasonCode: null, reasonText: '', ackLate: false });
    });
    expect(mockCalls[0]?.args).toMatchObject({ p_ack_late: false });
    expect(mockCalls[0]?.args).not.toHaveProperty('p_reason_code');
  });

  it('answers a refusal; a retry keeps its key, another ask and a success take a new one', async () => {
    mockRespond = () => Promise.resolve(refused('late_fee_not_acknowledged', 409));
    const { result } = await renderHook(() => useRemovePassenger());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.remove(input);
    });
    expect(outcome).toEqual({
      ok: false,
      error: { code: 'late_fee_not_acknowledged', params: {} },
    });
    await act(async () => {
      await result.current.remove(input);
    });
    await act(async () => {
      await result.current.remove({ ...input, reasonCode: 'emergency' });
    });
    mockRespond = () => Promise.resolve(ok(removed));
    await act(async () => {
      await result.current.remove({ ...input, reasonCode: 'emergency' });
    });
    await act(async () => {
      await result.current.remove({ ...input, reasonCode: 'emergency' });
    });
    expect(mockCalls.map((c) => c.args.p_client_request_id)).toEqual([
      KEY_1,
      KEY_1,
      KEY_2,
      KEY_2,
      '00000003-0000-4000-8000-000000000000',
    ]);
  });

  it('sends nothing for a second tap while the first runs, and answers an unreadable reply as unknown', async () => {
    mockRespond = () => new Promise(() => undefined);
    const first = await renderHook(() => useRemovePassenger());
    let second: unknown = 'unset';
    await act(async () => {
      void first.result.current.remove(input);
      second = await first.result.current.remove(input);
    });
    expect(second).toBeNull();
    expect(mockCalls).toHaveLength(1);
    await first.unmount();
    mockRespond = () => Promise.reject(new Error('boom'));
    const next = await renderHook(() => useRemovePassenger());
    let outcome: unknown;
    await act(async () => {
      outcome = await next.result.current.remove(input);
    });
    expect(outcome).toEqual({ ok: false, error: { code: 'unknown', params: {} } });
  });
});

describe('useWeeklySeat (B37)', () => {
  const weeklyTerms = { ...lateTerms, weekly: { series_booking_id: TRIP, weekday: 3 } };
  const read = () => renderHook(() => useWeeklySeat(BOOKING, true));

  it('reads the standing seat of the booking', async () => {
    mockRespond = () => Promise.resolve(ok(weeklyTerms));
    const { result } = await read();
    expect(mockCalls[0]?.args).toEqual({ p_booking_id: BOOKING, p_scope: 'weekly' });
    expect(result.current.query).toEqual({
      status: 'ready',
      seat: { seriesBookingId: TRIP, weekday: 3 },
    });
  });

  it('takes a refused scope as a seat that does not renew', async () => {
    mockRespond = () => Promise.resolve(refused('invalid_input', 400));
    const { result } = await read();
    expect(result.current.query).toEqual({ status: 'none' });
  });

  it('takes a fault as unknown, and reads again when asked', async () => {
    mockRespond = () => Promise.reject(new TypeError('Network request failed'));
    const { result } = await read();
    expect(result.current.query.status).toBe('error');
    mockRespond = () => Promise.resolve(ok(weeklyTerms));
    await act(() => result.current.refetch());
    expect(result.current.query.status).toBe('ready');
  });
});
