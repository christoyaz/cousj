// 05 §4.1 S-ERR (S0-70, S0-71): with data loaded earlier, a failed re-read keeps it and says "Couldn't
// refresh." with "Try again". Offline, the offline strip says why instead.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { useHome } from '../home-queries';

const mockGetHome = jest.fn<Promise<unknown>, [unknown, AbortSignal]>();
jest.mock('@cousj/api-client', () => ({
  getHome: (client: unknown, signal: AbortSignal) => mockGetHome(client, signal),
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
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
jest.mock('../../notifications', () => ({
  useBellCount: () => ({ count: 0, refetch: jest.fn() }),
}));

const home = {
  firstName: 'Rana',
  next: null,
  attention: { requestsToAnswer: 0, invites: 0, tripChanges: 0 },
};
const ok = { data: home, error: null };
const failed = { data: null, error: { code: 'unknown', params: {}, hint: null, status: 500 } };

async function loaded() {
  mockGetHome.mockResolvedValueOnce(ok);
  const hook = await renderHook(() => useHome());
  await waitFor(() => expect(hook.result.current.status).toBe('ready'));
  return hook.result;
}
const focusAgain = () =>
  act(async () => {
    mockFocusEffect?.();
    await Promise.resolve();
  });
const refreshOf = (query: ReturnType<typeof useHome>) =>
  query.status === 'ready' ? query.refresh : undefined;

describe('a Home re-read that fails', () => {
  beforeEach(() => {
    jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
    mockGetHome.mockReset();
  });
  afterEach(() => resetConnection());

  it('says so beside the kept Home, and a good read ends it', async () => {
    const result = await loaded();
    expect(refreshOf(result.current)).toBeUndefined();
    mockGetHome.mockResolvedValueOnce(failed);
    await focusAgain();
    expect(result.current).toMatchObject({ status: 'ready', home, refresh: { retrying: false } });
    mockGetHome.mockResolvedValueOnce(ok);
    await focusAgain();
    expect(refreshOf(result.current)).toBeUndefined();
  });

  it('reads again on Try again, busy while it runs', async () => {
    const result = await loaded();
    mockGetHome.mockResolvedValueOnce(failed);
    await focusAgain();
    let answer: (value: unknown) => void = () => undefined;
    mockGetHome.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await act(() => refreshOf(result.current)?.retry());
    expect(mockGetHome).toHaveBeenCalledTimes(3);
    expect(refreshOf(result.current)).toMatchObject({ retrying: true });
    await act(async () => {
      answer(failed);
      await Promise.resolve();
    });
    expect(refreshOf(result.current)).toMatchObject({ retrying: false });
  });

  it('reads again by itself once back online', async () => {
    const result = await loaded();
    mockGetHome.mockResolvedValueOnce(failed);
    await focusAgain();
    mockGetHome.mockResolvedValueOnce(ok);
    await act(() => setConnection({ offline: true }));
    await act(async () => {
      setConnection({ offline: false });
      await Promise.resolve();
    });
    expect(mockGetHome).toHaveBeenCalledTimes(3);
    await waitFor(() => expect(refreshOf(result.current)).toBeUndefined());
  });

  it('keeps nothing to say from a read that failed offline, before the next answers', async () => {
    const result = await loaded();
    await act(() => setConnection({ offline: true }));
    mockGetHome.mockResolvedValueOnce(failed);
    await focusAgain();
    mockGetHome.mockReturnValueOnce(new Promise(() => undefined));
    await act(() => setConnection({ offline: false }));
    expect(refreshOf(result.current)).toBeUndefined();
  });

  it('drops the line when offline takes over, so reconnecting says nothing', async () => {
    const result = await loaded();
    mockGetHome.mockResolvedValueOnce(failed);
    await focusAgain();
    await act(() => setConnection({ offline: true }));
    mockGetHome.mockReturnValueOnce(new Promise(() => undefined));
    await act(() => setConnection({ offline: false }));
    expect(refreshOf(result.current)).toBeUndefined();
  });
});
