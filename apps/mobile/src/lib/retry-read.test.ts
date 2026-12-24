// A read that failed and left the page with nothing to tap (B36, DS-09 walk): the page tries it again twice, a few
// seconds apart, as the pickup code does (usePickupCode), then leaves it. The failure belongs to the try that
// failed: a try still under way is not cut short by the clock of the one before. A new key starts again.
import { act, renderHook } from '@testing-library/react-native';
import { RETRIES, RETRY_AFTER_MS, useReadAgainAfterFailure } from './retry-read';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const props = (failedAt: number | null, key = 'a') => ({ failedAt, key });
const run = () =>
  renderHook(
    (p: { failedAt: number | null; key: string }) => useReadAgainAfterFailure(p.failedAt, p.key),
    { initialProps: props(null) },
  );
const wait = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

describe('useReadAgainAfterFailure', () => {
  it('stays at 0 while nothing failed', async () => {
    const { result } = await run();
    await wait(RETRY_AFTER_MS * 5);
    expect(result.current).toBe(0);
  });

  it('counts one try RETRY_AFTER_MS after the read failed', async () => {
    const { result, rerender } = await run();
    await rerender(props(0));
    expect(result.current).toBe(0);
    await wait(RETRY_AFTER_MS - 1);
    expect(result.current).toBe(0);
    await wait(1);
    expect(result.current).toBe(1);
  });

  it('waits for the try that is under way: no clock runs for a failure of the try before', async () => {
    const { result, rerender } = await run();
    await rerender(props(0));
    await wait(RETRY_AFTER_MS);
    expect(result.current).toBe(1);
    // The first try is still out (failedAt names try 0): no new count, however long it takes.
    await wait(RETRY_AFTER_MS * 5);
    expect(result.current).toBe(1);
    // Its own failure starts the next wait.
    await rerender(props(1));
    await wait(RETRY_AFTER_MS);
    expect(result.current).toBe(2);
  });

  it('stops after RETRIES', async () => {
    const { result, rerender } = await run();
    for (let n = 0; n <= RETRIES; n += 1) {
      await rerender(props(n));
      await wait(RETRY_AFTER_MS * 2);
    }
    expect(result.current).toBe(RETRIES);
  });

  it('does not count once the read that came back is fine', async () => {
    const { result, rerender } = await run();
    await rerender(props(0));
    await wait(RETRY_AFTER_MS);
    expect(result.current).toBe(1);
    await rerender(props(null));
    await wait(RETRY_AFTER_MS * 5);
    expect(result.current).toBe(1);
  });

  it('starts the tries again for another key, and again when the first key comes back', async () => {
    const { result, rerender } = await run();
    await rerender(props(0));
    await wait(RETRY_AFTER_MS);
    await rerender(props(1));
    await wait(RETRY_AFTER_MS);
    expect(result.current).toBe(RETRIES);
    await rerender(props(null, 'b'));
    expect(result.current).toBe(0);
    await rerender(props(null, 'a'));
    expect(result.current).toBe(0);
    await rerender(props(0, 'a'));
    await wait(RETRY_AFTER_MS);
    expect(result.current).toBe(1);
  });
});
