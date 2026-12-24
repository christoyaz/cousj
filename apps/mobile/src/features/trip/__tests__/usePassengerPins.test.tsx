// M28's read (05 M28 Reads; B32): search_passenger_requests through @cousj/api-client, under 05 §4.4's 10 s. The
// call is rate-limited on the server (08 §14.2), so the hook reads once per trip and again only when asked (no read
// on each focus); markInvited shows a row as "Invited" at once without a second read. searchPassengerRequests
// itself is tested in @cousj/api-client; here it is replaced by one the test drives.
import type { PassengerPin } from '@cousj/schemas';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { PASSENGER_PINS_TIMEOUT_MS, PIN_REFINE_TIMEOUT_MS } from '../usePassengerPins';
import { usePassengerPins } from '../usePassengerPins';

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const OTHER = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';

type Result =
  { data: PassengerPin[]; error: null } | { data: null; error: { code: string; params: object } };
const mockSearch = jest.fn<Promise<Result>, [unknown, string, AbortSignal]>();
const mockRefine = jest.fn<Promise<unknown>, [unknown, string, string[], AbortSignal]>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  getPinRefine: (client: unknown, id: string, ids: string[], signal: AbortSignal) =>
    mockRefine(client, id, ids, signal),
  searchPassengerRequests: (client: unknown, id: string, signal: AbortSignal) =>
    mockSearch(client, id, signal),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));

const pin = (id: string, invited = false): PassengerPin => ({
  id,
  passenger: { firstName: 'Maya', lastName: 'Khoury', verified: true },
  area: { centre: { lat: 33.9, lng: 35.5 }, radiusM: 500, locality: 'Jal el Dib' },
  timeKind: 'arrive_by',
  neededAt: '2026-12-21T05:45:00+00:00',
  note: null,
  estDetourS: 240,
  timeDeltaS: 0,
  invited,
});
const A = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const B = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const ok = (pins: PassengerPin[]): Result => ({ data: pins, error: null });

beforeEach(() => {
  mockSearch.mockReset();
  mockRefine.mockReset();
  mockRefine.mockResolvedValue({ data: { mode: 'estimates_only', results: [] }, error: null });
});

describe('usePassengerPins', () => {
  it('reads the trip once and shows the rows, an invited one as invited (it survives a reload)', async () => {
    let answer: (r: Result) => void = () => undefined;
    mockSearch.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const { result } = await renderHook(() => usePassengerPins(TRIP));
    expect(result.current.query).toEqual({ status: 'loading' });
    await act(async () => {
      answer(ok([pin(A, true), pin(B)]));
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.query.status).toBe('ready'));
    expect(result.current.query).toMatchObject({
      pins: [
        { id: A, invited: true },
        { id: B, invited: false },
      ],
    });
    expect(mockSearch).toHaveBeenCalledTimes(1);
    expect(mockSearch).toHaveBeenCalledWith('client', TRIP, expect.any(AbortSignal));
  });

  it('reads an empty list as ready with no pins', async () => {
    mockSearch.mockResolvedValue(ok([]));
    const { result } = await renderHook(() => usePassengerPins(TRIP));
    await waitFor(() => expect(result.current.query).toEqual({ status: 'ready', pins: [] }));
  });

  it("is notFound for the server's not_found and for an id that is no uuid (no call)", async () => {
    mockSearch.mockResolvedValue({ data: null, error: { code: 'not_found', params: {} } });
    const { result } = await renderHook(() => usePassengerPins(TRIP));
    await waitFor(() => expect(result.current.query).toEqual({ status: 'notFound' }));
    mockSearch.mockClear();
    const bad = await renderHook(() => usePassengerPins('nope'));
    expect(bad.result.current.query).toEqual({ status: 'notFound' });
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it('keeps another error (rate_limited) as an error and reads again only on refetch', async () => {
    mockSearch.mockResolvedValueOnce({ data: null, error: { code: 'rate_limited', params: {} } });
    const { result } = await renderHook(() => usePassengerPins(TRIP));
    await waitFor(() => expect(result.current.query.status).toBe('error'));
    expect(result.current.query).toMatchObject({
      error: { code: 'rate_limited' },
      retrying: false,
    });
    let answer: (r: Result) => void = () => undefined;
    mockSearch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    await act(() => {
      result.current.refetch();
      return Promise.resolve();
    });
    expect(result.current.query).toMatchObject({ status: 'error', retrying: true });
    await act(async () => {
      answer(ok([pin(A)]));
      await Promise.resolve();
    });
    expect(result.current.query.status).toBe('ready');
    expect(mockSearch).toHaveBeenCalledTimes(2);
  });

  it('is an unknown error when the call throws', async () => {
    mockSearch.mockRejectedValue(new Error('network'));
    const { result } = await renderHook(() => usePassengerPins(TRIP));
    await waitFor(() =>
      expect(result.current.query).toMatchObject({ status: 'error', error: { code: 'unknown' } }),
    );
  });

  it("never shows one trip's rows under another trip", async () => {
    mockSearch.mockResolvedValue(ok([pin(A)]));
    const { result, rerender } = await renderHook((id: string) => usePassengerPins(id), {
      initialProps: TRIP,
    });
    await waitFor(() => expect(result.current.query.status).toBe('ready'));
    mockSearch.mockImplementation(() => new Promise(() => undefined));
    await rerender(OTHER);
    expect(result.current.query).toEqual({ status: 'loading' });
  });

  it('aborts a read left behind and drops its answer', async () => {
    let signal: AbortSignal | undefined;
    let settle: (r: Result) => void = () => undefined;
    mockSearch.mockImplementation((_c, _id, s) => {
      signal = s;
      return new Promise((resolve) => {
        settle = resolve;
      });
    });
    const { result, unmount } = await renderHook(() => usePassengerPins(TRIP));
    await unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      settle(ok([pin(A)]));
      await Promise.resolve();
    });
    expect(result.current.query).toEqual({ status: 'loading' });
  });

  it('shows a row as invited at once with markInvited, without a second read', async () => {
    mockSearch.mockResolvedValue(ok([pin(A), pin(B)]));
    const { result } = await renderHook(() => usePassengerPins(TRIP));
    await waitFor(() => expect(result.current.query.status).toBe('ready'));
    await act(() => {
      result.current.markInvited(A);
      return Promise.resolve();
    });
    expect(result.current.query).toMatchObject({
      pins: [
        { id: A, invited: true },
        { id: B, invited: false },
      ],
    });
    expect(mockSearch).toHaveBeenCalledTimes(1);
    // A pin that is not in the list changes nothing.
    await act(() => {
      result.current.markInvited('00000000-0000-4000-8000-000000000000');
      return Promise.resolve();
    });
    expect(result.current.query).toMatchObject({ pins: [{ id: A, invited: true }, { id: B }] });
  });

  it('takes a row away with dropPin, without a second read', async () => {
    mockSearch.mockResolvedValue(ok([pin(A), pin(B)]));
    const { result } = await renderHook(() => usePassengerPins(TRIP));
    await waitFor(() => expect(result.current.query.status).toBe('ready'));
    await act(() => {
      result.current.dropPin(A);
      return Promise.resolve();
    });
    expect(result.current.query).toMatchObject({ pins: [{ id: B }] });
    expect(mockSearch).toHaveBeenCalledTimes(1);
  });

  it('aborts a read that hangs for 10 s (05 §4.4) and shows the timeout as an error', async () => {
    jest.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      mockSearch.mockImplementation(
        (_c, _id, s) =>
          new Promise((resolve) => {
            signal = s;
            s.addEventListener('abort', () =>
              resolve({ data: null, error: { code: 'timeout', params: {} } }),
            );
          }),
      );
      const { result } = await renderHook(() => usePassengerPins(TRIP));
      expect(signal?.aborted).toBe(false);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(PASSENGER_PINS_TIMEOUT_MS - 1);
      });
      expect(signal?.aborted).toBe(false);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(signal?.aborted).toBe(true);
      expect(result.current.query).toMatchObject({ status: 'error', error: { code: 'timeout' } });
    } finally {
      jest.useRealTimers();
    }
  });

  it('drops the answer of a read that refetch left behind, even when it settles last', async () => {
    const answers: ((r: Result) => void)[] = [];
    mockSearch.mockImplementation(
      () =>
        new Promise((resolve) => {
          answers.push(resolve);
        }),
    );
    const { result } = await renderHook(() => usePassengerPins(TRIP));
    await act(() => {
      result.current.refetch();
      return Promise.resolve();
    });
    expect(answers).toHaveLength(2);
    await act(async () => {
      answers[1]?.(ok([pin(A)]));
      await Promise.resolve();
    });
    await act(async () => {
      // The first read was aborted: its answer is the timeout the signal's abort turns into.
      answers[0]?.({ data: null, error: { code: 'timeout', params: {} } });
      await Promise.resolve();
    });
    expect(result.current.query).toMatchObject({ status: 'ready', pins: [{ id: A }] });
  });

  it('changes nothing with markInvited while loading, after an error or when notFound', async () => {
    mockSearch.mockResolvedValue({ data: null, error: { code: 'rate_limited', params: {} } });
    const failed = await renderHook(() => usePassengerPins(TRIP));
    await waitFor(() => expect(failed.result.current.query.status).toBe('error'));
    const before = failed.result.current.query;
    await act(() => {
      failed.result.current.markInvited(A);
      return Promise.resolve();
    });
    expect(failed.result.current.query).toBe(before);
    mockSearch.mockImplementation(() => new Promise(() => undefined));
    const loading = await renderHook(() => usePassengerPins(OTHER));
    await act(() => {
      loading.result.current.markInvited(A);
      return Promise.resolve();
    });
    expect(loading.result.current.query).toEqual({ status: 'loading' });
  });

  it('pins the read time limit at 10 s (05 §4.4)', () => {
    expect(PASSENGER_PINS_TIMEOUT_MS).toBe(10_000);
  });

  it('keeps the shown rows while refetch reads again', async () => {
    mockSearch.mockResolvedValueOnce(ok([pin(A)]));
    const { result } = await renderHook(() => usePassengerPins(TRIP));
    await waitFor(() => expect(result.current.query.status).toBe('ready'));
    mockSearch.mockImplementationOnce(() => new Promise(() => undefined));
    await act(() => {
      result.current.refetch();
      return Promise.resolve();
    });
    expect(result.current.query).toMatchObject({ status: 'ready', pins: [{ id: A }] });
  });
});

// 04 §2.6: the rows are refined in one call before they are shown, so none moves under the driver's finger.
describe('usePassengerPins, refined', () => {
  const C = '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f';
  const refined = (id: string, detourS: number) => ({
    id,
    detourS,
    detourMin: detourS / 60,
    campusEtaAt: '2026-12-21T05:52:00+00:00',
    breaksPromise: false,
  });
  const ready = async () => {
    const hook = await renderHook(() => usePassengerPins(TRIP));
    await waitFor(() => expect(hook.result.current.query.status).toBe('ready'));
    const query = hook.result.current.query;
    return query.status === 'ready' ? query.pins : [];
  };

  it('asks about the trip and its pins, ranks by the refined detour and drops a pin left out', async () => {
    mockSearch.mockResolvedValue(ok([pin(A), pin(B), pin(C)]));
    mockRefine.mockResolvedValue({
      data: { mode: 'refined', results: [refined(A, 600), refined(C, 240)] },
      error: null,
    });
    const pins = await ready();
    expect(mockRefine).toHaveBeenCalledWith('client', TRIP, [A, B, C], expect.any(AbortSignal));
    // The order is the refined one; each row keeps the search's own numbers (the student, 18 Dec 2026).
    expect(pins).toEqual([pin(C), pin(A)]);
  });

  it('keeps a pin left out when my invite to it is pending', async () => {
    mockSearch.mockResolvedValue(ok([pin(A, true), pin(B)]));
    mockRefine.mockResolvedValue({
      data: { mode: 'refined', results: [refined(B, 120)] },
      error: null,
    });
    expect((await ready()).map((p) => p.id)).toEqual([B, A]);
  });

  it.each([
    ['only estimates', { data: { mode: 'estimates_only', results: [] }, error: null }],
    ['a refusal', { data: null, error: { code: 'rate_limited', params: {} } }],
  ])('shows the rows as searched after %s', async (_name, answer) => {
    mockSearch.mockResolvedValue(ok([pin(A), pin(B)]));
    mockRefine.mockResolvedValue(answer);
    expect(await ready()).toEqual([pin(A), pin(B)]);
  });

  it('shows the rows as searched when the refine throws', async () => {
    mockSearch.mockResolvedValue(ok([pin(A)]));
    mockRefine.mockRejectedValue(new Error('no functions client'));
    expect(await ready()).toEqual([pin(A)]);
  });

  it('asks nothing when no pin matches', async () => {
    mockSearch.mockResolvedValue(ok([]));
    expect(await ready()).toEqual([]);
    expect(mockRefine).not.toHaveBeenCalled();
  });

  it('does not wait for a refine that stalls', async () => {
    jest.useFakeTimers();
    mockSearch.mockResolvedValue(ok([pin(A)]));
    mockRefine.mockImplementation(() => new Promise(() => undefined));
    const hook = await renderHook(() => usePassengerPins(TRIP));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(PIN_REFINE_TIMEOUT_MS);
    });
    expect(hook.result.current.query).toEqual({ status: 'ready', pins: [pin(A)] });
    jest.useRealTimers();
  });
});
