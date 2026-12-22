// useHome: get_home once per focus, under the time limit; an answer is ready, a refusal or a throw an error.
// useHomeBell: the bell's unread count, read again each time Home regains focus (05 M11; B25's note).
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useHome, useHomeBell } from '../home-queries';

const mockGetHome = jest.fn<Promise<unknown>, [unknown, AbortSignal]>();
jest.mock('@cousj/api-client', () => ({
  getHome: (client: unknown, signal: AbortSignal) => mockGetHome(client, signal),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
// The last focus effect Home asked for: calling it again is the page regaining focus.
let mockFocusEffect: (() => void | (() => void)) | undefined;
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useFocusEffect: (effect: () => () => void) => {
      mockFocusEffect = effect;
      useEffect(effect, [effect]);
    },
  };
});
const mockRefetch = jest.fn();
let mockBellCount: number | null = null;
jest.mock('../../notifications', () => ({
  useBellCount: () => ({ count: mockBellCount, refetch: mockRefetch }),
}));

const home = {
  firstName: 'Rana',
  next: null,
  attention: { requestsToAnswer: 0, invites: 0, tripChanges: 0 },
};

describe('useHome', () => {
  beforeEach(() => {
    mockGetHome.mockReset();
    // jest's AppState has no subscription to hand back.
    jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  });
  afterEach(() => jest.restoreAllMocks());

  it('reads get_home and answers ready', async () => {
    mockGetHome.mockResolvedValue({ data: home, error: null });
    const { result } = await renderHook(() => useHome());
    await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', home }));
    expect(result.current.status === 'ready' && result.current.readAt).toBeInstanceOf(Date);
    expect(mockGetHome).toHaveBeenCalledTimes(1);
  });

  it('answers error on a refusal and on a throw, keeping nothing of it', async () => {
    mockGetHome.mockResolvedValue({ data: null, error: { code: 'account_inactive', params: {} } });
    const first = await renderHook(() => useHome());
    await waitFor(() => expect(first.result.current).toEqual({ status: 'error' }));
    mockGetHome.mockRejectedValue(new Error('boom'));
    const second = await renderHook(() => useHome());
    await waitFor(() => expect(second.result.current).toEqual({ status: 'error' }));
  });

  it('reads again when the app returns to the foreground while Home is focused, and stops listening when it loses focus', async () => {
    let onChange: ((state: string) => void) | undefined;
    const remove = jest.fn();
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      listener: (state: string) => void,
    ) => {
      onChange = listener;
      return { remove };
    }) as never);
    try {
      mockGetHome.mockResolvedValue({ data: home, error: null });
      const { result, unmount } = await renderHook(() => useHome());
      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(mockGetHome).toHaveBeenCalledTimes(1);
      await act(() => {
        onChange?.('background');
      });
      expect(mockGetHome).toHaveBeenCalledTimes(1);
      await act(() => {
        onChange?.('active');
      });
      expect(mockGetHome).toHaveBeenCalledTimes(2);
      await unmount();
      expect(remove).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps the loaded Home, marked stale, when a re-read on return to the foreground fails; the next answer clears it', async () => {
    let onChange: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      listener: (state: string) => void,
    ) => {
      onChange = listener;
      return { remove: jest.fn() };
    }) as never);
    mockGetHome.mockResolvedValueOnce({ data: home, error: null });
    const { result } = await renderHook(() => useHome());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mockGetHome.mockRejectedValueOnce(new Error('Network request failed'));
    await act(() => {
      onChange?.('active');
    });
    await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', stale: true }));
    mockGetHome.mockResolvedValueOnce({ data: home, error: null });
    await act(() => {
      onChange?.('active');
    });
    await waitFor(() =>
      expect(result.current.status === 'ready' && result.current.stale).toBe(false),
    );
  });

  it("a stale Home takes the failure's clock, so the title never names the old day", async () => {
    let onChange: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      listener: (state: string) => void,
    ) => {
      onChange = listener;
      return { remove: jest.fn() };
    }) as never);
    jest.useFakeTimers({
      now: new Date('2026-12-15T18:00:00Z'),
      doNotFake: ['nextTick', 'setImmediate'],
    });
    try {
      mockGetHome.mockResolvedValueOnce({ data: home, error: null });
      const { result } = await renderHook(() => useHome());
      await waitFor(() => expect(result.current.status).toBe('ready'));
      jest.setSystemTime(new Date('2026-12-16T04:30:00Z'));
      mockGetHome.mockRejectedValueOnce(new Error('Network request failed'));
      await act(() => {
        onChange?.('active');
      });
      await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', stale: true }));
      expect(result.current.status === 'ready' && result.current.readAt.toISOString()).toBe(
        '2026-12-16T04:30:00.000Z',
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('a refusal on return to the foreground keeps nothing, and a failed read on focus keeps nothing', async () => {
    let onChange: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      listener: (state: string) => void,
    ) => {
      onChange = listener;
      return { remove: jest.fn() };
    }) as never);
    mockGetHome.mockResolvedValueOnce({ data: home, error: null });
    const { result } = await renderHook(() => useHome());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mockGetHome.mockResolvedValueOnce({
      data: null,
      error: { code: 'account_inactive', params: {} },
    });
    await act(() => {
      onChange?.('active');
    });
    await waitFor(() => expect(result.current).toEqual({ status: 'error' }));
    mockGetHome.mockResolvedValueOnce({ data: home, error: null });
    await act(() => {
      mockFocusEffect?.();
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mockGetHome.mockRejectedValueOnce(new Error('Network request failed'));
    await act(() => {
      mockFocusEffect?.();
    });
    await waitFor(() => expect(result.current).toEqual({ status: 'error' }));
  });

  it('a read that a newer one replaced never sets state, even when it fails late', async () => {
    let onChange: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      listener: (state: string) => void,
    ) => {
      onChange = listener;
      return { remove: jest.fn() };
    }) as never);
    let failFirst: (reason: Error) => void = () => undefined;
    mockGetHome.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        failFirst = reject;
      }),
    );
    mockGetHome.mockReturnValueOnce(new Promise(() => undefined));
    const { result } = await renderHook(() => useHome());
    await act(() => {
      onChange?.('active');
    });
    await act(async () => {
      failFirst(new Error('aborted'));
      await Promise.resolve();
    });
    expect(result.current).toEqual({ status: 'loading' });
  });

  it('aborts the read when the page loses focus', async () => {
    let seen: AbortSignal | undefined;
    mockGetHome.mockImplementation((_client, signal) => {
      seen = signal;
      return new Promise(() => undefined);
    });
    const { unmount } = await renderHook(() => useHome());
    await unmount();
    expect(seen?.aborted).toBe(true);
  });
});

describe('useHomeBell', () => {
  beforeEach(() => {
    mockRefetch.mockReset();
    mockBellCount = null;
  });

  it('answers the unread count, 0 until the first read answers', async () => {
    const { result, rerender } = await renderHook(() => useHomeBell());
    expect(result.current).toBe(0);
    mockBellCount = 3;
    await rerender({});
    expect(result.current).toBe(3);
  });

  it("leaves the first read to the bell's own mount, then reads again each time Home regains focus", async () => {
    await renderHook(() => useHomeBell());
    expect(mockRefetch).not.toHaveBeenCalled();
    await act(() => {
      mockFocusEffect?.();
    });
    expect(mockRefetch).toHaveBeenCalledTimes(1);
    await act(() => {
      mockFocusEffect?.();
    });
    expect(mockRefetch).toHaveBeenCalledTimes(2);
  });
});
