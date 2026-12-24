// The active campuses' points for Home's map (05 M11), read once per mount through @cousj/api-client's
// listCampusPoints under 05 §4.4's 10 s. A read left behind when the screen goes is aborted and its answer
// dropped; a failed read is `error` and the map is left out (the card works without it). The read is a fake.
import type { CampusPoint } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { RETRIES, RETRY_AFTER_MS } from '../../../lib/retry-read';
import { CAMPUSES_READ_TIMEOUT_MS } from '../useActiveCampuses';
import { useCampusPoints } from '../useCampusPoints';
import { resetConnection, setConnection } from '../../../lib/connection';

type Answer =
  | { data: readonly CampusPoint[]; error: null }
  | { data: null; error: { code: string; params: object } };

const calls: {
  signal: AbortSignal;
  answer: (value: Answer) => void;
  fail: (reason: unknown) => void;
}[] = [];

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@cousj/api-client', () => ({
  listCampusPoints: (_client: unknown, signal: AbortSignal) =>
    new Promise<Answer>((resolve, reject) => {
      calls.push({ signal, answer: resolve, fail: reject });
    }),
}));

const CST: CampusPoint = {
  id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a',
  code: 'CST',
  shortName: 'CST Mar Roukoz',
  at: { lat: 33.8653, lng: 35.5632 },
};

beforeEach(() => {
  calls.length = 0;
});

describe('useCampusPoints', () => {
  it('reads the points once and gives them in the server order', async () => {
    const { result } = await renderHook(() => useCampusPoints());
    expect(result.current).toEqual({ status: 'loading' });
    await act(() => {
      calls[0]?.answer({ data: [CST], error: null });
    });
    expect(result.current).toEqual({ status: 'ready', points: [CST] });
    expect(calls).toHaveLength(1);
  });

  it('is error on a refused or a failed read', async () => {
    const { result, unmount } = await renderHook(() => useCampusPoints());
    await act(() => {
      calls[0]?.answer({ data: null, error: { code: 'unknown', params: {} } });
    });
    expect(result.current).toEqual({ status: 'error' });
    await unmount();
    const again = await renderHook(() => useCampusPoints());
    await act(() => {
      calls[1]?.fail(new Error('network down'));
    });
    expect(again.result.current).toEqual({ status: 'error' });
  });

  it('aborts a read the screen leaves behind, and drops its answer', async () => {
    const { result, unmount } = await renderHook(() => useCampusPoints());
    const signal = calls[0]?.signal;
    expect(signal?.aborted).toBe(false);
    await unmount();
    expect(signal?.aborted).toBe(true);
    await act(() => {
      calls[0]?.answer({ data: [CST], error: null });
    });
    expect(result.current).toEqual({ status: 'loading' });
  });

  it("gives up at 05 §4.4's 10 s", async () => {
    jest.useFakeTimers();
    try {
      const { result } = await renderHook(() => useCampusPoints());
      await act(() => {
        jest.advanceTimersByTime(CAMPUSES_READ_TIMEOUT_MS);
      });
      expect(calls[0]?.signal.aborted).toBe(true);
      await act(() => {
        calls[0]?.fail(new DOMException('aborted', 'AbortError'));
      });
      expect(result.current).toEqual({ status: 'error' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('reads again after a failure, a few seconds apart, and shows the points once one answers', async () => {
    jest.useFakeTimers();
    try {
      const { result } = await renderHook(() => useCampusPoints());
      await act(() => {
        calls[0]?.fail(new Error('network down'));
      });
      expect(result.current).toEqual({ status: 'error' });
      await act(() => {
        jest.advanceTimersByTime(RETRY_AFTER_MS);
      });
      expect(calls).toHaveLength(2);
      await act(() => {
        calls[1]?.answer({ data: [CST], error: null });
      });
      expect(result.current).toEqual({ status: 'ready', points: [CST] });
      await act(() => {
        jest.advanceTimersByTime(RETRY_AFTER_MS * 5);
      });
      expect(calls).toHaveLength(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not cut a try short that is still under way, and shows its late answer', async () => {
    jest.useFakeTimers();
    try {
      const { result } = await renderHook(() => useCampusPoints());
      await act(() => {
        calls[0]?.fail(new Error('network down'));
      });
      await act(() => {
        jest.advanceTimersByTime(RETRY_AFTER_MS);
      });
      expect(calls).toHaveLength(2);
      // The try has most of its 10 s: the 4 s of the first wait must not abort it or start another.
      await act(() => {
        jest.advanceTimersByTime(RETRY_AFTER_MS * 2);
      });
      expect(calls).toHaveLength(2);
      expect(calls[1]?.signal.aborted).toBe(false);
      await act(() => {
        calls[1]?.answer({ data: [CST], error: null });
      });
      expect(result.current).toEqual({ status: 'ready', points: [CST] });
    } finally {
      jest.useRealTimers();
    }
  });

  it('gives up after the tries and stays error', async () => {
    jest.useFakeTimers();
    try {
      const { result } = await renderHook(() => useCampusPoints());
      for (let n = 0; n <= RETRIES; n += 1) {
        await act(() => {
          calls[n]?.fail(new Error('network down'));
        });
        await act(() => {
          jest.advanceTimersByTime(RETRY_AFTER_MS);
        });
      }
      expect(calls).toHaveLength(RETRIES + 1);
      expect(result.current).toEqual({ status: 'error' });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('useCampusPoints, after an offline start', () => {
  afterEach(() => resetConnection());

  // Home draws its map only with these: read once, an offline start left "Map unavailable" until a restart.
  it('reads again when the connection comes back after a failed read, and only then', async () => {
    const { result } = await renderHook(() => useCampusPoints());
    await act(() => setConnection({ offline: true }));
    await act(() => {
      calls[0]?.fail(new Error('down'));
    });
    expect(result.current).toEqual({ status: 'error' });
    expect(calls).toHaveLength(1);
    await act(() => setConnection({ offline: false }));
    expect(calls).toHaveLength(2);
    await act(() => {
      calls[1]?.answer({ data: [CST], error: null });
    });
    expect(result.current).toEqual({ status: 'ready', points: [CST] });
    await act(() => setConnection({ offline: true }));
    await act(() => setConnection({ offline: false }));
    expect(calls).toHaveLength(2);
  });

  it("does not let a waiting try cut short the read the connection's return started", async () => {
    jest.useFakeTimers();
    try {
      await renderHook(() => useCampusPoints());
      await act(() => setConnection({ offline: true }));
      await act(() => {
        calls[0]?.fail(new Error('down'));
      });
      await act(() => setConnection({ offline: false }));
      expect(calls).toHaveLength(2);
      await act(() => {
        jest.advanceTimersByTime(RETRY_AFTER_MS);
      });
      expect(calls).toHaveLength(2);
      expect(calls[1]?.signal.aborted).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('useCampusPoints, after an offline start', () => {
  afterEach(() => resetConnection());

  // Home draws its map only with these: read once, an offline start left "Map unavailable" until a restart.
  it('reads again when the connection comes back after a failed read, and only then', async () => {
    const { result } = await renderHook(() => useCampusPoints());
    await act(() => setConnection({ offline: true }));
    await act(() => {
      calls[0]?.fail(new Error('down'));
    });
    expect(result.current).toEqual({ status: 'error' });
    expect(calls).toHaveLength(1);
    await act(() => setConnection({ offline: false }));
    expect(calls).toHaveLength(2);
    await act(() => {
      calls[1]?.answer({ data: [CST], error: null });
    });
    expect(result.current).toEqual({ status: 'ready', points: [CST] });
    await act(() => setConnection({ offline: true }));
    await act(() => setConnection({ offline: false }));
    expect(calls).toHaveLength(2);
  });
});
