// The block of a member (05 M63; 03 `block_user`): one `block_user` under one key per confirmation, kept after a
// failure so a retry of a block that did reach the server returns it, and a new key once it went through. A tap
// while a block runs sends nothing. A refusal shows only as `error`. The call is replaced; fictitious personas.
import type { RpcResult } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { useBlockMember } from '../useBlockMember';

const MAYA = '5b000000-0000-4000-8000-000000000001';

let mockKeys = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));

const mockBlock = jest.fn<
  Promise<RpcResult<{ blocked: boolean }>>,
  [unknown, Record<string, unknown>, AbortSignal]
>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  blockUser: (client: unknown, input: Record<string, unknown>, signal: AbortSignal) =>
    mockBlock(client, input, signal),
}));

const done = { data: { blocked: true }, error: null } as unknown as RpcResult<{ blocked: boolean }>;
const refused = { data: null, error: { code: 'unknown', params: {} } } as RpcResult<{
  blocked: boolean;
}>;

beforeEach(() => {
  mockKeys = 0;
  mockBlock.mockReset();
});

async function press(result: { current: ReturnType<typeof useBlockMember> }) {
  let outcome: Awaited<ReturnType<ReturnType<typeof useBlockMember>['block']>> = null;
  await act(async () => {
    outcome = await result.current.block(MAYA);
  });
  return outcome;
}

describe('useBlockMember', () => {
  it('blocks the member with one key and says so', async () => {
    mockBlock.mockResolvedValue(done);
    const { result } = await renderHook(() => useBlockMember());
    expect(result.current.status).toBe('idle');
    expect(await press(result)).toBe('blocked');
    expect(mockBlock).toHaveBeenCalledWith(
      'client',
      { userId: MAYA, clientRequestId: '00000001-0000-4000-8000-000000000000' },
      expect.any(AbortSignal),
    );
    expect(result.current.status).toBe('idle');
  });

  it('shows a refusal or a thrown call as an error, and retries under the same key', async () => {
    mockBlock.mockResolvedValueOnce(refused);
    const { result } = await renderHook(() => useBlockMember());
    expect(await press(result)).toBe('failed');
    expect(result.current.status).toBe('error');
    mockBlock.mockRejectedValueOnce(new Error('boom'));
    expect(await press(result)).toBe('failed');
    mockBlock.mockResolvedValueOnce(done);
    expect(await press(result)).toBe('blocked');
    const keys = mockBlock.mock.calls.map((call) => call[1].clientRequestId);
    expect(new Set(keys).size).toBe(1);
  });

  it('clears a failure on reset', async () => {
    mockBlock.mockResolvedValueOnce(refused);
    const { result } = await renderHook(() => useBlockMember());
    await press(result);
    expect(result.current.status).toBe('error');
    await act(() => {
      result.current.reset();
    });
    expect(result.current.status).toBe('idle');
  });

  it('takes a new key after the block went through', async () => {
    mockBlock.mockResolvedValue(done);
    const { result } = await renderHook(() => useBlockMember());
    await press(result);
    await press(result);
    const keys = mockBlock.mock.calls.map((call) => call[1].clientRequestId);
    expect(new Set(keys).size).toBe(2);
  });

  it('ignores a second tap while one is running', async () => {
    let finish: (value: RpcResult<{ blocked: boolean }>) => void = () => undefined;
    mockBlock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result } = await renderHook(() => useBlockMember());
    let first: Promise<unknown> = Promise.resolve();
    let second: unknown = 'unset';
    await act(async () => {
      first = result.current.block(MAYA);
      second = await result.current.block(MAYA);
    });
    expect(second).toBeNull();
    expect(result.current.status).toBe('blocking');
    await act(async () => {
      finish(done);
      await first;
    });
    expect(mockBlock).toHaveBeenCalledTimes(1);
  });
});
