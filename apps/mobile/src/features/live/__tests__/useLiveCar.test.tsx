// The passenger's live car hook (B38a; 05 M36): joins the trip's shared watcher while the trip is under way, reads the
// session row again when the trip is read again and when the app comes back to the front, counts the silence up on
// its own clock, and lets the watcher go when the trip is over or the screen leaves.
import type { LiveWatch, LiveWatchHandlers } from '@cousj/api-client';
import type { LivePos } from '@cousj/schemas';
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { setLiveCarDeps } from '../live-car';
import { useLiveCar } from '../useLiveCar';

const EXP = '2026-12-18T10:00:00.000Z';
const POS: LivePos = {
  v: 2,
  seq: 1,
  ts: 5,
  status: 'moving',
  lat: 33.9,
  lng: 35.4,
  acc: 10,
  eta: { stops: [], src: 'model' },
};

describe('useLiveCar', () => {
  let handlers: LiveWatchHandlers | undefined;
  let refresh: jest.Mock;
  let close: jest.Mock;
  let watches: number;
  let appListener: ((status: string) => void) | undefined;
  let remove: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-22T07:00:00Z'));
    handlers = undefined;
    refresh = jest.fn();
    close = jest.fn();
    watches = 0;
    remove = jest.fn();
    appListener = undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      listener: (status: string) => void,
    ) => {
      appListener = listener;
      return { remove };
    }) as unknown as typeof AppState.addEventListener);
    setLiveCarDeps({
      watch: (_tripId, h) => {
        watches += 1;
        handlers = h;
        const watch: LiveWatch = { refresh, close };
        return watch;
      },
      now: () => Date.now(),
    });
  });
  afterEach(() => {
    setLiveCarDeps();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('makes no watcher and gives nothing while the trip is not under way', async () => {
    const { result } = await renderHook(() => useLiveCar('trip-1', false, 'a'));
    expect(result.current).toBeNull();
    expect(watches).toBe(0);
  });

  it('gives "live" and no car at first, then the car where the last position put it', async () => {
    const { result } = await renderHook(() => useLiveCar('trip-1', true, 'a'));
    expect(result.current).toEqual({ marker: null, line: { kind: 'live' } });
    await act(() => {
      handlers?.onSession({ status: 'active', sessionId: 's', expiresAt: EXP });
      handlers?.onPos(POS);
    });
    expect(result.current).toEqual({
      marker: { lat: 33.9, lng: 35.4, stale: false },
      line: { kind: 'live' },
    });
  });

  it('counts the silence up on its own clock, from the time the position arrived', async () => {
    const { result } = await renderHook(() => useLiveCar('trip-1', true, 'a'));
    await act(() => {
      handlers?.onSession({ status: 'active', sessionId: 's', expiresAt: EXP });
      handlers?.onPos(POS);
    });
    await act(() => {
      jest.advanceTimersByTime(40_000);
    });
    expect(result.current?.line).toEqual({ kind: 'live' });
    await act(() => {
      jest.advanceTimersByTime(5_000);
    });
    expect(result.current?.line).toEqual({ kind: 'stale', elapsedMs: 45_000 });
    expect(result.current?.marker?.stale).toBe(true);
  });

  it('reads the session again when the trip is read again, not on the first render', async () => {
    const { rerender } = await renderHook(
      ({ key }: { key: string }) => useLiveCar('trip-1', true, key),
      { initialProps: { key: 'a' } },
    );
    expect(refresh).not.toHaveBeenCalled();
    await rerender({ key: 'b' });
    expect(refresh).toHaveBeenCalledTimes(1);
    await rerender({ key: 'b' });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('reads the session again when the app comes back to the front, and only then', async () => {
    await renderHook(() => useLiveCar('trip-1', true, 'a'));
    appListener?.('background');
    expect(refresh).not.toHaveBeenCalled();
    appListener?.('active');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('takes the clock again when the app comes back, so an old car never draws fresh', async () => {
    const { result } = await renderHook(() => useLiveCar('trip-1', true, 'a'));
    await act(() => {
      handlers?.onSession({ status: 'active', sessionId: 's', expiresAt: EXP });
      handlers?.onPos(POS);
    });
    // the phone slept for ten minutes: the 5 s clock did not tick
    jest.setSystemTime(new Date('2026-12-22T07:10:00Z'));
    await act(() => {
      appListener?.('active');
    });
    expect(result.current?.marker?.stale).toBe(true);
    expect(result.current?.line.kind).toBe('stale');
  });

  it('lets the watcher, the clock and the app listener go when the trip is over', async () => {
    const { result, rerender } = await renderHook(
      ({ on }: { on: boolean }) => useLiveCar('trip-1', on, 'a'),
      { initialProps: { on: true } },
    );
    await act(() => {
      handlers?.onSession({ status: 'active', sessionId: 's', expiresAt: EXP });
      handlers?.onPos(POS);
    });
    await rerender({ on: false });
    expect(close).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(result.current).toBeNull();
    // a trip that runs again starts clean: no car from before
    await rerender({ on: true });
    expect(result.current).toEqual({ marker: null, line: { kind: 'live' } });
  });

  it('lets the watcher go when the screen leaves', async () => {
    const { unmount } = await renderHook(() => useLiveCar('trip-1', true, 'a'));
    await unmount();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
