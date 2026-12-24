// A read that failed and shows nothing to tap (B36, DS-09 walk): the page tries it again twice, a few seconds
// apart, as the pickup code does (usePickupCode), then leaves it. A new key starts the tries again.
import { act, renderHook } from '@testing-library/react-native';
import { RETRIES, RETRY_AFTER_MS, useReadAgainAfterFailure } from './retry-read';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const props = (failed: boolean, key = 'a') => ({ failed, key });
const run = () =>
  renderHook((p: { failed: boolean; key: string }) => useReadAgainAfterFailure(p.failed, p.key), {
    initialProps: props(false),
  });

describe('useReadAgainAfterFailure', () => {
  it('stays at 0 while nothing failed', async () => {
    const { result } = await run();
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS * 5);
    });
    expect(result.current).toBe(0);
  });

  it('counts one try each RETRY_AFTER_MS while the read has failed, and stops after RETRIES', async () => {
    const { result, rerender } = await run();
    await rerender(props(true));
    expect(result.current).toBe(0);
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS - 1);
    });
    expect(result.current).toBe(0);
    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current).toBe(1);
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS * 10);
    });
    expect(result.current).toBe(RETRIES);
  });

  it('does not count while the read that came back is fine', async () => {
    const { result, rerender } = await run();
    await rerender(props(true));
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS);
    });
    expect(result.current).toBe(1);
    await rerender(props(false));
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS * 5);
    });
    expect(result.current).toBe(1);
  });

  it('starts the tries again for another key', async () => {
    const { result, rerender } = await run();
    await rerender(props(true));
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS * 5);
    });
    expect(result.current).toBe(RETRIES);
    await rerender(props(true, 'b'));
    expect(result.current).toBe(0);
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS);
    });
    expect(result.current).toBe(1);
  });
});
