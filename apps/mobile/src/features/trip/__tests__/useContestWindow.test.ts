// useContestWindow: the server's contest window in minutes (03 §3.12), read once while wanted under 05 §4.4's 10 s; a
// failed read leaves null and is tried again the next time it is wanted; a read left behind when the screen goes is
// aborted and its answer dropped.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useContestWindow } from '../useContestWindow';

const mockGet = jest.fn<Promise<unknown>, [unknown, AbortSignal]>();
jest.mock('@cousj/api-client', () => ({
  getContestWindow: (client: unknown, signal: AbortSignal) => mockGet(client, signal),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const failure = { data: null, error: { code: 'network', params: {}, hint: null, status: 0 } };

beforeEach(() => mockGet.mockReset());

describe('useContestWindow', () => {
  it('reads nothing until it is wanted, then once', async () => {
    mockGet.mockResolvedValue({ data: 3, error: null });
    const { result, rerender } = await renderHook(
      ({ wanted }: { wanted: boolean }) => useContestWindow(wanted),
      { initialProps: { wanted: false } },
    );
    expect(result.current).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
    await rerender({ wanted: true });
    await waitFor(() => expect(result.current).toBe(3));
    await rerender({ wanted: false });
    await rerender({ wanted: true });
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('stays null on a failed or a thrown read and reads again when it is wanted again', async () => {
    mockGet
      .mockResolvedValueOnce(failure)
      .mockRejectedValueOnce(new Error('Network request failed'));
    const { result, rerender } = await renderHook(
      ({ wanted }: { wanted: boolean }) => useContestWindow(wanted),
      { initialProps: { wanted: true } },
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
    expect(result.current).toBeNull();
    await rerender({ wanted: false });
    await rerender({ wanted: true });
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(result.current).toBeNull();
    mockGet.mockResolvedValueOnce({ data: 1440, error: null });
    await rerender({ wanted: false });
    await rerender({ wanted: true });
    await waitFor(() => expect(result.current).toBe(1440));
  });

  it('aborts a read left behind and drops its answer', async () => {
    let signal: AbortSignal | undefined;
    let answer: (value: unknown) => void = () => undefined;
    mockGet.mockImplementation((_client, s) => {
      signal = s;
      return new Promise((resolve) => {
        answer = resolve;
      });
    });
    const { result, unmount } = await renderHook(() => useContestWindow(true));
    await waitFor(() => expect(signal).toBeDefined());
    await unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      answer({ data: 3, error: null });
      await Promise.resolve();
    });
    expect(result.current).toBeNull();
  });
});
