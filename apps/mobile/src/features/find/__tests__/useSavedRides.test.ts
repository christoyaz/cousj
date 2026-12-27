// useSavedRides (05 M69, M22; B91): a later read that does not get through keeps the list already shown (05 §4.1,
// "Showing what was last loaded"); a refusal (saved rides are off) does not.
import type { RpcResult, SavedSearch } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { useSavedRides } from '../useSavedRides';

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));
const mockList = jest.fn<Promise<RpcResult<SavedSearch[]>>, [unknown, AbortSignal]>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listSavedSearches: (client: unknown, signal: AbortSignal) => mockList(client, signal),
}));

const RIDE = { id: 's1' } as unknown as SavedSearch;
const fail = (code: 'network' | 'timeout' | 'invalid_input'): RpcResult<SavedSearch[]> => ({
  data: null,
  error: { code, params: {}, hint: null } as RpcResult<SavedSearch[]>['error'] & object,
});

async function loaded() {
  mockList.mockResolvedValueOnce({ data: [RIDE], error: null });
  const hook = await renderHook(() => useSavedRides());
  await act(async () => {});
  return hook;
}

async function reread(retry: () => void) {
  await act(async () => {
    retry();
    await Promise.resolve();
  });
  await act(async () => {});
}

describe('useSavedRides, reading again', () => {
  beforeEach(() => mockList.mockReset());

  it.each(['network', 'timeout'] as const)('keeps the list after a %s fault', async (code) => {
    const { result } = await loaded();
    mockList.mockResolvedValueOnce(fail(code));
    await reread(result.current.retry);
    expect(result.current.state).toEqual({ status: 'ready', rides: [RIDE] });
  });

  it('keeps the list when the call throws', async () => {
    const { result } = await loaded();
    mockList.mockRejectedValueOnce(new Error('boom'));
    await reread(result.current.retry);
    expect(result.current.state).toEqual({ status: 'ready', rides: [RIDE] });
  });

  it('drops the list when the server refuses', async () => {
    const { result } = await loaded();
    mockList.mockResolvedValueOnce(fail('invalid_input'));
    await reread(result.current.retry);
    expect(result.current.state).toEqual({ status: 'error', retrying: false });
  });
});
