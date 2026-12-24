// M17's two lists (05 M17), each read when the picker opens. They are optional tools, silent when a read fails;
// a read that failed is tried again twice, a few seconds apart (B36, DS-09 walk), so the common spots and the
// recent points appear after one blip. The readers are fakes.
import type { Place, RecentPin } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { RETRY_AFTER_MS } from '../../../lib/retry-read';
import { usePinLists } from '../pin-lists';

const PLACE = { id: 'p1', label: 'Zouk Mosbeh' } as unknown as Place;
const RECENT = { id: 'r1' } as unknown as RecentPin;

let placeAnswers: ('fail' | 'error' | readonly Place[])[] = [];
let recentAnswers: ('fail' | readonly RecentPin[])[] = [];
let placeCalls = 0;
let recentCalls = 0;
const readPlaces = () => {
  const answer = placeAnswers[placeCalls++] ?? 'fail';
  if (answer === 'fail') return Promise.reject(new Error('offline'));
  if (answer === 'error')
    return Promise.resolve({ data: null, error: { code: 'unknown', params: {} } });
  return Promise.resolve({ data: answer, error: null });
};
const readRecent = () => {
  const answer = recentAnswers[recentCalls++] ?? 'fail';
  if (answer === 'fail') return Promise.reject(new Error('offline'));
  return Promise.resolve({ data: answer, error: null });
};

beforeEach(() => {
  jest.useFakeTimers();
  placeAnswers = [];
  recentAnswers = [];
  placeCalls = 0;
  recentCalls = 0;
});
afterEach(() => jest.useRealTimers());

const run = () =>
  renderHook(() =>
    usePinLists(
      readPlaces as never,
      readRecent as never,
      'c1c1c1c1-0000-4000-8000-000000000001',
      true,
    ),
  );

describe('usePinLists', () => {
  it('reads each list once when the read answers', async () => {
    placeAnswers = [[PLACE]];
    recentAnswers = [[RECENT]];
    const { result } = await run();
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toEqual({ places: [PLACE], recent: [RECENT] });
    await act(() => {
      jest.advanceTimersByTime(RETRY_AFTER_MS * 5);
    });
    expect([placeCalls, recentCalls]).toEqual([1, 1]);
  });

  it('reads a failed list again after a few seconds and shows it', async () => {
    placeAnswers = ['fail', [PLACE]];
    recentAnswers = [[RECENT]];
    const { result } = await run();
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toEqual({ places: [], recent: [RECENT] });
    await act(async () => {
      jest.advanceTimersByTime(RETRY_AFTER_MS);
      await Promise.resolve();
    });
    expect(result.current).toEqual({ places: [PLACE], recent: [RECENT] });
    expect([placeCalls, recentCalls]).toEqual([2, 1]);
  });

  it('reads a refused list again too, and gives up after two tries', async () => {
    placeAnswers = ['error', 'error', 'error', [PLACE]];
    const { result } = await run();
    for (let n = 0; n < 5; n += 1) {
      await act(async () => {
        jest.advanceTimersByTime(RETRY_AFTER_MS);
        await Promise.resolve();
      });
    }
    expect(placeCalls).toBe(3);
    expect(result.current.places).toEqual([]);
  });
});
