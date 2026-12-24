// M67's read (05 M67; B26): the support address from get_public_config(). A read that failed or timed out says
// "not available" and is tried again twice, a few seconds apart (B36, DS-09 walk), so one blip does not leave
// the page without it. The read is a fake.
import { act, renderHook } from '@testing-library/react-native';
import { RETRIES, RETRY_AFTER_MS } from '../../../lib/retry-read';
import { SUPPORT_TIMEOUT_MS, useSupportAddress } from '../queries';

const calls: {
  signal: AbortSignal;
  answer: (value: { supportEmail: string | null } | null) => void;
  fail: (reason: unknown) => void;
}[] = [];

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@cousj/api-client', () => ({
  getPublicConfig: (_client: unknown, signal: AbortSignal) =>
    new Promise((resolve, reject) => {
      calls.push({ signal, answer: resolve, fail: reject });
    }),
}));

beforeEach(() => {
  calls.length = 0;
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe('useSupportAddress', () => {
  it('gives the address of a read that answers, and reads once', async () => {
    const { result } = await renderHook(() => useSupportAddress());
    expect(result.current).toEqual({ status: 'loading' });
    await act(() => {
      calls[0]?.answer({ supportEmail: 'help@cousj.test' });
    });
    expect(result.current).toEqual({ status: 'ready', address: 'help@cousj.test' });
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS * 5);
    });
    expect(calls).toHaveLength(1);
  });

  it('reads again after a failure and shows the address when the second read answers', async () => {
    const { result } = await renderHook(() => useSupportAddress());
    await act(() => {
      calls[0]?.fail(new Error('offline'));
    });
    expect(result.current).toEqual({ status: 'ready', address: null });
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS);
    });
    expect(calls).toHaveLength(2);
    await act(() => {
      calls[1]?.answer({ supportEmail: 'help@cousj.test' });
    });
    expect(result.current).toEqual({ status: 'ready', address: 'help@cousj.test' });
  });

  it('tries again after the 10 s limit too, and gives up after the tries', async () => {
    const { result } = await renderHook(() => useSupportAddress());
    for (let n = 0; n <= RETRIES; n += 1) {
      await act(() => {
        jest.advanceTimersByTime(SUPPORT_TIMEOUT_MS);
      });
      await act(() => {
        jest.advanceTimersByTime(RETRY_AFTER_MS);
      });
    }
    expect(calls).toHaveLength(RETRIES + 1);
    expect(result.current).toEqual({ status: 'ready', address: null });
  });

  it('does not read again when the config simply has no address', async () => {
    const { result } = await renderHook(() => useSupportAddress());
    await act(() => {
      calls[0]?.answer({ supportEmail: null });
    });
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS * 5);
    });
    expect(calls).toHaveLength(1);
    expect(result.current).toEqual({ status: 'ready', address: null });
  });
});
