// useHome: get_home once per focus, under the time limit; an answer is ready, a refusal or a throw an error.
// useHomeBell: the bell's unread count, read again each time Home regains focus (05 M11; B25's note).
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useHome } from '../home-queries';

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
const mockBellCount: number | null = null;
jest.mock('../../notifications', () => ({
  useBellCount: () => ({ count: mockBellCount, refetch: mockRefetch }),
}));

const home = {
  firstName: 'Rana',
  next: null,
  attention: { requestsToAnswer: 0, invites: 0, tripChanges: 0 },
};

// Proof (states-main 24 Dec): 05 M11 S0-88, offline the next ride "from the last load" stays under the strip;
// §4.1 S-ERR "with data loaded earlier, the data stays".
describe('Home re-read on focus while offline', () => {
  beforeEach(() => {
    jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  });
  it('keeps the loaded Home when the read on focus gets no answer', async () => {
    mockGetHome.mockResolvedValueOnce({ data: home, error: null });
    const { result } = await renderHook(() => useHome());
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mockGetHome.mockResolvedValueOnce({
      data: null,
      error: { code: 'network', params: {}, hint: null, status: 0 },
    });
    await act(async () => {
      mockFocusEffect?.();
      await Promise.resolve();
    });
    expect(mockGetHome).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ status: 'ready', home });
  });

  it("moves the kept Home's clock on, so its day labels are those of now", async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    try {
      jest.setSystemTime(new Date('2026-12-24T19:00:00+02:00'));
      mockGetHome.mockResolvedValueOnce({ data: home, error: null });
      const { result } = await renderHook(() => useHome());
      await waitFor(() => expect(result.current.status).toBe('ready'));
      jest.setSystemTime(new Date('2026-12-25T07:30:00+02:00'));
      mockGetHome.mockResolvedValueOnce({
        data: null,
        error: { code: 'network', params: {}, hint: null, status: 0 },
      });
      await act(async () => {
        mockFocusEffect?.();
        await Promise.resolve();
      });
      expect(result.current).toMatchObject({ status: 'ready', home });
      expect(result.current.status === 'ready' ? result.current.readAt.toISOString() : null).toBe(
        new Date('2026-12-25T07:30:00+02:00').toISOString(),
      );
    } finally {
      jest.useRealTimers();
    }
  });
});
