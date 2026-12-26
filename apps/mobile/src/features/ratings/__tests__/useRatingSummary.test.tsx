// useRatingSummary (05 M15, M49; B76): read again each time the screen takes focus; a failed re-read keeps the last
// answer, and a failed first read is tried again on the next focus.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useRatingSummary } from '../useRatingSummary';

let mockFocus: () => void = () => undefined;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual<typeof import('react')>('react');
    mockFocus = effect;
    useEffect(effect, [effect]);
  },
}));

const mockRpc = jest.fn<unknown, [string]>();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => ({ abortSignal: () => Promise.resolve(mockRpc(name)) }),
  }),
}));

const OFF = { data: null, error: null, status: 200 };
const DOWN = { data: null, error: { message: 'x', code: 'P0001' }, status: 500 };

beforeEach(() => jest.clearAllMocks());

it('reads again on the next focus after a failed first read', async () => {
  mockRpc.mockReturnValueOnce(DOWN).mockReturnValue(OFF);
  const { result } = await renderHook(() => useRatingSummary());
  await waitFor(() => expect(result.current.query.status).toBe('error'));
  await act(() => {
    mockFocus();
    return Promise.resolve();
  });
  await waitFor(() => expect(result.current.query.status).toBe('ready'));
});

it('keeps the last answer when a re-read fails', async () => {
  mockRpc.mockReturnValueOnce(OFF).mockReturnValue(DOWN);
  const { result } = await renderHook(() => useRatingSummary());
  await waitFor(() => expect(result.current.query.status).toBe('ready'));
  await act(() => {
    mockFocus();
    return Promise.resolve();
  });
  await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2));
  expect(result.current.query.status).toBe('ready');
});
