// The shared upcoming trips a block would cancel (05 M63; 03 `get_block_effects`), read when the sheet opens
// under 05 §4.4's 10 s: `not_found` (a member the caller may not block, or an unknown id) is its own state so
// the route shows M68 and never says "blocked"; a failure is `error` with Try again; an id that is no uuid makes
// no call. A read left behind is aborted. The call is replaced here; the persona is fictitious.
import type { BlockEffect, RpcResult } from '@cousj/api-client';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useBlockEffects } from '../useBlockEffects';

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));

const MAYA = '5b000000-0000-4000-8000-000000000001';
const JAD = '5b000000-0000-4000-8000-000000000002';

const mockRead = jest.fn<Promise<RpcResult<BlockEffect[]>>, [unknown, string, AbortSignal]>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  getBlockEffects: (client: unknown, userId: string, signal: AbortSignal) =>
    mockRead(client, userId, signal),
}));

const trip: BlockEffect = {
  tripId: 't1',
  departureAt: '2026-12-28T04:25:00Z',
  direction: 'to_campus',
  campusShortName: 'CST',
};
const ok = (data: BlockEffect[]) => ({ data, error: null }) as RpcResult<BlockEffect[]>;
const refused = (code: string) =>
  ({ data: null, error: { code, params: {} } }) as RpcResult<BlockEffect[]>;

beforeEach(() => mockRead.mockReset());

describe('useBlockEffects', () => {
  it('reads the member and gives the shared trips, loading until the answer comes', async () => {
    let answer: (value: RpcResult<BlockEffect[]>) => void = () => undefined;
    mockRead.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = await renderHook(() => useBlockEffects(MAYA));
    expect(result.current.query.status).toBe('loading');
    await act(async () => {
      answer(ok([trip]));
      await Promise.resolve();
    });
    expect(mockRead).toHaveBeenCalledWith('client', MAYA, expect.any(AbortSignal));
    expect(result.current.query).toEqual({ status: 'ready', effects: [trip] });
  });

  it('says ready with no trips when nothing is shared', async () => {
    mockRead.mockResolvedValue(ok([]));
    const { result } = await renderHook(() => useBlockEffects(MAYA));
    await waitFor(() => expect(result.current.query).toEqual({ status: 'ready', effects: [] }));
  });

  it('keeps not_found apart from other errors, and a thrown call is an error', async () => {
    mockRead.mockResolvedValue(refused('not_found'));
    const first = await renderHook(() => useBlockEffects(MAYA));
    await waitFor(() => expect(first.result.current.query.status).toBe('notFound'));
    mockRead.mockResolvedValue(refused('timeout'));
    const second = await renderHook(() => useBlockEffects(MAYA));
    await waitFor(() => expect(second.result.current.query.status).toBe('error'));
    mockRead.mockRejectedValue(new Error('boom'));
    const third = await renderHook(() => useBlockEffects(MAYA));
    await waitFor(() => expect(third.result.current.query.status).toBe('error'));
  });

  it('makes no call for an id that is no uuid, and says not found', async () => {
    const { result } = await renderHook(() => useBlockEffects(''));
    expect(result.current.query.status).toBe('notFound');
    expect(mockRead).not.toHaveBeenCalled();
  });

  it('reads again on retry, keeping the error as retrying meanwhile', async () => {
    mockRead.mockResolvedValueOnce(refused('timeout'));
    const { result } = await renderHook(() => useBlockEffects(MAYA));
    await waitFor(() => expect(result.current.query.status).toBe('error'));
    mockRead.mockResolvedValueOnce(ok([trip]));
    await act(() => {
      result.current.retry();
    });
    await waitFor(() => expect(result.current.query.status).toBe('ready'));
    expect(mockRead).toHaveBeenCalledTimes(2);
  });

  it("never shows one member's answer under another's id, and aborts the read left behind", async () => {
    const signals: AbortSignal[] = [];
    mockRead.mockImplementation((_client, _id, signal) => {
      signals.push(signal);
      return new Promise(() => undefined);
    });
    const { rerender } = await renderHook(({ id }: { id: string }) => useBlockEffects(id), {
      initialProps: { id: MAYA },
    });
    await rerender({ id: JAD });
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
  });
});
