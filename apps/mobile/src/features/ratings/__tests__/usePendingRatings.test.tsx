// The rides still to rate (B75): a re-read that fails keeps the list already shown (05 §4.1 S-ERR); a first read
// that fails is an error, with Try again (M48).
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { usePendingRatings } from '../usePendingRatings';

const mockRpc = jest.fn<unknown, [string]>();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => ({ abortSignal: () => Promise.resolve(mockRpc(name)) }),
  }),
}));

const failed = { data: null, error: { message: 'x', code: 'P0001' }, status: 500 };
const ride = {
  booking_id: '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c',
  trip_id: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
  ratee_role: 'driver',
  other: {
    user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
    first_name: 'Karim',
    last_name: 'Haddad',
    verified: true,
  },
  direction: 'to_campus',
  campus_code: 'CST',
  departure_at: '2026-12-21T05:30:00+00:00',
};
const ok = { data: [ride], error: null, status: 200 };

beforeEach(() => mockRpc.mockReset());

it('keeps the list when the read for a new key fails', async () => {
  mockRpc.mockReturnValueOnce(ok).mockReturnValue(failed);
  const hook = await renderHook(({ key }: { key: string }) => usePendingRatings(true, key), {
    initialProps: { key: 'a' },
  });
  await waitFor(() => expect(hook.result.current.query.status).toBe('ready'));
  await act(async () => hook.rerender({ key: 'b' }));
  expect(mockRpc).toHaveBeenCalledTimes(2);
  expect(hook.result.current.query).toMatchObject({ status: 'ready', rides: [{}] });
});

it('a first read that fails is an error, and Try again reads again', async () => {
  mockRpc.mockReturnValueOnce(failed).mockReturnValue(ok);
  const hook = await renderHook(() => usePendingRatings(true));
  await waitFor(() => expect(hook.result.current.query.status).toBe('error'));
  await act(async () => hook.result.current.refetch());
  await waitFor(() => expect(hook.result.current.query.status).toBe('ready'));
});
