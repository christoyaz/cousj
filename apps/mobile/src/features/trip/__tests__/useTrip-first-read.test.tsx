// useTrip reads once more, silently, when the first read of a trip loses its answer (B27, run 53290788599: the
// server said not_found, the answer's body never came, and the page showed "Something went wrong").
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { TRIP_READ_TIMEOUT_MS, useTrip } from '../useTrip';

const mockGetTrip = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  getTrip: (_client: unknown, id: string, signal: AbortSignal) =>
    mockGetTrip(id, signal) as unknown,
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const TRIP_ID = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const OTHER_ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const TRIP = { relation: 'passenger', id: TRIP_ID };
const failed = (code: string) => ({ data: null, error: { code, params: {} } });

describe("useTrip's first read", () => {
  beforeEach(() => mockGetTrip.mockReset());

  it.each(['unknown', 'network'])(
    'reads once more when the answer is lost (%s), and shows only the loading page meanwhile',
    async (code) => {
      let answer: (value: unknown) => void = () => undefined;
      mockGetTrip.mockResolvedValueOnce(failed(code)).mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const { result } = await renderHook(() => useTrip(TRIP_ID));
      await waitFor(() => expect(mockGetTrip).toHaveBeenCalledTimes(2));
      expect(result.current.query).toEqual({ status: 'loading' });
      await act(async () => {
        answer(failed('not_found'));
        await Promise.resolve();
      });
      await waitFor(() => expect(result.current.query).toEqual({ status: 'notFound' }));
      expect(mockGetTrip).toHaveBeenCalledTimes(2);
    },
  );

  it('reads once more when the read itself throws', async () => {
    mockGetTrip
      .mockRejectedValueOnce(new Error('lost'))
      .mockResolvedValueOnce({ data: TRIP, error: null });
    const { result } = await renderHook(() => useTrip(TRIP_ID));
    await waitFor(() => expect(result.current.query).toEqual({ status: 'ready', trip: TRIP }));
  });

  it('shows the error when the second answer is lost too', async () => {
    mockGetTrip.mockResolvedValue(failed('unknown'));
    const { result } = await renderHook(() => useTrip(TRIP_ID));
    await waitFor(() => expect(result.current.query.status).toBe('error'));
    expect(mockGetTrip).toHaveBeenCalledTimes(2);
  });

  it.each(['not_found', 'timeout', 'edge_blocked', 'account_inactive'])(
    'does not read again after %s',
    async (code) => {
      mockGetTrip.mockResolvedValue(failed(code));
      const { result } = await renderHook(() => useTrip(TRIP_ID));
      await waitFor(() => expect(result.current.query.status).not.toBe('loading'));
      expect(mockGetTrip).toHaveBeenCalledTimes(1);
    },
  );

  it('reads a page already shown once only', async () => {
    mockGetTrip.mockResolvedValueOnce({ data: TRIP, error: null });
    const { result } = await renderHook(() => useTrip(TRIP_ID));
    await waitFor(() => expect(result.current.query.status).toBe('ready'));
    mockGetTrip.mockResolvedValue(failed('unknown'));
    await act(async () => {
      result.current.refetch();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.query.status).toBe('error'));
    expect(mockGetTrip).toHaveBeenCalledTimes(2);
  });

  it('gives another trip its own second read', async () => {
    mockGetTrip.mockResolvedValueOnce({ data: TRIP, error: null });
    const hook = await renderHook((id: string) => useTrip(id), { initialProps: TRIP_ID });
    await waitFor(() => expect(hook.result.current.query.status).toBe('ready'));
    mockGetTrip.mockResolvedValueOnce(failed('unknown')).mockResolvedValueOnce(failed('not_found'));
    await hook.rerender(OTHER_ID);
    await waitFor(() => expect(hook.result.current.query).toEqual({ status: 'notFound' }));
  });

  it('does not read again once the page is gone', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockGetTrip.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const hook = await renderHook(() => useTrip(TRIP_ID));
    await hook.unmount();
    await act(async () => {
      answer(failed('network'));
      await Promise.resolve();
    });
    expect(mockGetTrip).toHaveBeenCalledTimes(1);
  });

  it('gives the second read its own full time limit', async () => {
    jest.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      let lose: (value: unknown) => void = () => undefined;
      mockGetTrip.mockImplementation((_id: string, signal: AbortSignal) => {
        signals.push(signal);
        return new Promise((resolve) => {
          if (signals.length === 1) lose = resolve;
        });
      });
      await renderHook(() => useTrip(TRIP_ID));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(TRIP_READ_TIMEOUT_MS - 1_000);
        lose(failed('unknown'));
        await jest.advanceTimersByTimeAsync(TRIP_READ_TIMEOUT_MS - 1);
      });
      expect(signals).toHaveLength(2);
      expect(signals[1]?.aborted).toBe(false);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(signals[1]?.aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
