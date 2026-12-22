// M32's two calls as hooks (B36; 05 M32): useTripChange reads get_last_trip_change for a seat while the page says
// the trip changed (and again when its edit_seq moves), never when it did not; useKeepSeat sends
// acknowledge_trip_change with the edit_seq the passenger saw. Each under 05 §4.4's 10 s; a page left aborts them.
import { act, renderHook } from '@testing-library/react-native';
import { useKeepSeat, useTripChange } from '../useTripChange';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };
const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer> = () => Promise.reject(new Error('unset'));

jest.mock('expo-crypto', () => ({ randomUUID: () => '00000001-0000-4000-8000-000000000000' }));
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

const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const refused = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: '{}' },
  status,
});
const change = {
  change_id: 7,
  edit_seq: 2,
  created_at: '2026-12-21T10:00:00+00:00',
  acknowledged: false,
  fields: [
    { name: 'departure_at', old: '2026-12-28T05:25:00+00:00', new: '2026-12-28T05:35:00+00:00' },
  ],
  new_pickup_eta_at: '2026-12-28T05:49:00+00:00',
};

beforeEach(() => {
  mockCalls.length = 0;
});

describe('useTripChange', () => {
  it('reads nothing while the trip has not changed', async () => {
    const { result } = await renderHook(() => useTripChange(BOOKING, 2, false));
    expect(mockCalls).toHaveLength(0);
    expect(result.current.query).toEqual({ status: 'loading' });
  });

  it("reads the booking's last change once the page says it changed", async () => {
    mockRespond = () => Promise.resolve(ok(change));
    const { result } = await renderHook(() => useTripChange(BOOKING, 2, true));
    expect(mockCalls).toEqual([
      expect.objectContaining({ name: 'get_last_trip_change', args: { p_booking_id: BOOKING } }),
    ]);
    expect(result.current.query).toMatchObject({
      status: 'ready',
      change: { editSeq: 2, newPickupEtaAt: '2026-12-28T05:49:00+00:00' },
    });
  });

  it('reads again when the trip is edited again, and shows loading until the new answer', async () => {
    mockRespond = () => Promise.resolve(ok(change));
    const { result, rerender } = await renderHook(
      ({ seq }: { seq: number }) => useTripChange(BOOKING, seq, true),
      { initialProps: { seq: 2 } },
    );
    let release: (answer: Answer) => void = () => undefined;
    mockRespond = () => new Promise((resolve) => (release = resolve));
    await rerender({ seq: 3 });
    expect(result.current.query).toEqual({ status: 'loading' });
    await act(async () => {
      release(ok({ ...change, edit_seq: 3 }));
      await Promise.resolve();
    });
    expect(mockCalls).toHaveLength(2);
    expect(result.current.query).toMatchObject({ status: 'ready', change: { editSeq: 3 } });
  });

  it('answers a failure, takes a null answer for one too, and reads again on refetch', async () => {
    mockRespond = () => Promise.resolve(refused('forbidden', 403));
    const { result } = await renderHook(() => useTripChange(BOOKING, 2, true));
    expect(result.current.query).toEqual({
      status: 'error',
      error: { code: 'forbidden', params: {} },
    });
    mockRespond = () => Promise.resolve(ok(null));
    await act(async () => {
      result.current.refetch();
      await Promise.resolve();
    });
    expect(result.current.query).toEqual({
      status: 'error',
      error: { code: 'unknown', params: {} },
    });
    mockRespond = () => Promise.resolve(ok(change));
    await act(async () => {
      result.current.refetch();
      await Promise.resolve();
    });
    expect(mockCalls).toHaveLength(3);
    expect(result.current.query.status).toBe('ready');
  });

  it('aborts the read when the page goes', async () => {
    mockRespond = () => new Promise(() => undefined);
    const { unmount } = await renderHook(() => useTripChange(BOOKING, 2, true));
    const [call] = mockCalls;
    await unmount();
    expect(call?.signal.aborted).toBe(true);
  });
});

describe('useKeepSeat', () => {
  it('sends the edit_seq the passenger saw and answers ok', async () => {
    mockRespond = () => Promise.resolve(ok({ booking_id: BOOKING, edit_seq_seen: 2 }));
    const { result } = await renderHook(() => useKeepSeat());
    let answer: unknown;
    await act(async () => {
      answer = await result.current.keep({ bookingId: BOOKING, editSeq: 2 });
    });
    expect(mockCalls).toEqual([
      expect.objectContaining({
        name: 'acknowledge_trip_change',
        args: { p_booking_id: BOOKING, p_edit_seq: 2 },
      }),
    ]);
    expect(answer).toEqual({ ok: true });
  });

  it('answers the refusal, and a malformed answer as unknown', async () => {
    mockRespond = () => Promise.resolve(refused('invalid_state', 409));
    const { result } = await renderHook(() => useKeepSeat());
    let answer: unknown;
    await act(async () => {
      answer = await result.current.keep({ bookingId: BOOKING, editSeq: 2 });
    });
    expect(answer).toMatchObject({ ok: false, error: { code: 'invalid_state' } });
    mockRespond = () => Promise.resolve(ok({ nope: true }));
    await act(async () => {
      answer = await result.current.keep({ bookingId: BOOKING, editSeq: 2 });
    });
    expect(answer).toEqual({ ok: false, error: { code: 'unknown', params: {} } });
  });
});
