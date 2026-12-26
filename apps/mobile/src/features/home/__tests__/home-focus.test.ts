// Home's default camera reads (04 §4.5 rules 1 to 3): the member's most recent pin with the most recent campus,
// else the last known position (only where the OS permission was already given) with the nearest campus, else
// nothing, and the camera frames every campus. The reads are optional: a failed or slow one is silent, and the
// wait for them is short. The points the hook gives are rounded to 2 decimals. The readers are fakes.
import type { CampusPoint } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { HOME_FOCUS_WAIT_MS, useHomeFocus, type HomeReaders } from '../home-focus';

const CSM: CampusPoint = {
  id: 'csm',
  code: 'CSM',
  shortName: 'CSM',
  at: { lat: 33.89, lng: 35.5 },
};
const CSZ: CampusPoint = {
  id: 'csz',
  code: 'CSZ',
  shortName: 'CSZ',
  at: { lat: 33.85, lng: 35.9 },
};
const POINTS = [CSM, CSZ];
const PIN = {
  label: 'Home',
  point: { lat: 33.84123, lng: 35.88456 },
  lastUsedAt: '2026-12-10T08:00:00+02:00',
};
const ok = <T>(data: T) => Promise.resolve({ data, error: null });
const refused = () =>
  Promise.resolve({ data: null, error: { code: 'unknown', params: {} } as never });

function readers(over: Partial<HomeReaders> = {}): HomeReaders {
  return {
    pins: () => ok([]),
    campuses: () => ok([]),
    position: () => Promise.resolve({ granted: false, last: null }),
    ...over,
  };
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe('useHomeFocus', () => {
  it('rule 1: the most recent pin, rounded, with the most recent campus', async () => {
    const { result } = await renderHook(() =>
      useHomeFocus(
        POINTS,
        readers({
          pins: () => ok([PIN]),
          campuses: () => ok([{ campusId: 'csz', lastChosenAt: '2026-12-09T08:00:00+02:00' }]),
        }),
      ),
    );
    await settle();
    expect(result.current).toEqual({
      status: 'ready',
      focus: { area: { lat: 33.84, lng: 35.88 }, campus: CSZ.at },
      position: false,
    });
  });

  it('rule 1 without a recent campus: the nearest campus to the pin', async () => {
    const { result } = await renderHook(() =>
      useHomeFocus(POINTS, readers({ pins: () => ok([PIN]) })),
    );
    await settle();
    expect(result.current).toMatchObject({
      focus: { area: { lat: 33.84, lng: 35.88 }, campus: CSZ.at },
    });
  });

  it('rule 2: the last known position, rounded, with the nearest campus and the position dot', async () => {
    const { result } = await renderHook(() =>
      useHomeFocus(
        POINTS,
        readers({
          position: () => Promise.resolve({ granted: true, last: { lat: 33.8851, lng: 35.5049 } }),
        }),
      ),
    );
    await settle();
    expect(result.current).toEqual({
      status: 'ready',
      focus: { area: { lat: 33.89, lng: 35.5 }, campus: CSM.at },
      position: true,
    });
  });

  it('rule 1 wins over a position, which still shows its dot when the permission was given', async () => {
    const { result } = await renderHook(() =>
      useHomeFocus(
        POINTS,
        readers({
          pins: () => ok([PIN]),
          position: () => Promise.resolve({ granted: true, last: { lat: 33.8851, lng: 35.5049 } }),
        }),
      ),
    );
    await settle();
    expect(result.current).toMatchObject({
      focus: { area: { lat: 33.84, lng: 35.88 } },
      position: true,
    });
  });

  it('rule 3: no pin and no position is no focus, and no dot without the permission', async () => {
    const { result } = await renderHook(() => useHomeFocus(POINTS, readers()));
    await settle();
    expect(result.current).toEqual({ status: 'ready', focus: null, position: false });
  });

  it('a refused, failed or malformed read is silent and falls to the next rule', async () => {
    const { result } = await renderHook(() =>
      useHomeFocus(
        POINTS,
        readers({
          pins: refused,
          campuses: () => Promise.reject(new Error('down')),
          position: () => Promise.reject(new Error('no module')),
        }),
      ),
    );
    await settle();
    expect(result.current).toEqual({ status: 'ready', focus: null, position: false });
  });

  it('reads nothing until the campus points are there, then waits only a short time for a slow read', async () => {
    jest.useFakeTimers();
    try {
      const pins = jest.fn(() => new Promise<never>(() => undefined));
      const { result, rerender } = await renderHook(
        ({ points }: { points: readonly CampusPoint[] | null }) =>
          useHomeFocus(points, readers({ pins })),
        { initialProps: { points: null as readonly CampusPoint[] | null } },
      );
      expect(result.current).toEqual({ status: 'loading' });
      expect(pins).not.toHaveBeenCalled();
      await rerender({ points: POINTS });
      expect(pins).toHaveBeenCalledTimes(1);
      expect(result.current).toEqual({ status: 'loading' });
      await act(() => {
        jest.advanceTimersByTime(HOME_FOCUS_WAIT_MS);
      });
      expect(result.current).toEqual({ status: 'ready', focus: null, position: false });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('useHomeFocus, a member outside Lebanon', () => {
  // A frame that holds Paris and a Beirut campus is clamped to the closest zoom out (9) and shows neither.
  it.each([
    ['Paris', { lat: 48.85, lng: 2.35 }],
    ['Larnaca, across the water', { lat: 34.92, lng: 33.62 }],
  ])('ignores a last position in %s: the camera frames the campuses', async (_name, last) => {
    const { result } = await renderHook(() =>
      useHomeFocus(POINTS, readers({ position: () => Promise.resolve({ granted: true, last }) })),
    );
    await settle();
    expect(result.current).toEqual({ status: 'ready', focus: null, position: true });
  });

  it('keeps a position in the south of Lebanon, beside its nearest campus', async () => {
    const { result } = await renderHook(() =>
      useHomeFocus(
        POINTS,
        readers({
          position: () => Promise.resolve({ granted: true, last: { lat: 33.56, lng: 35.37 } }),
        }),
      ),
    );
    await settle();
    expect(result.current).toMatchObject({ focus: { campus: CSM.at } });
  });
});
