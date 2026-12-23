// M63b's reads and writes (05 M63b; 03 `list_blocked_users`, `unblock_user`; B39): the blocked members read when
// the page opens under 05 §4.4's 10 s, shown as the full name only; Unblock calls `unblock_user` for one member
// and drops that row once it went through; a refusal or a thrown call keeps the row and says `failed`; a tap on
// the member already being unblocked sends nothing. Try again reads again. The calls are replaced here.
import type { BlockedUser, RpcResult } from '@cousj/api-client';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useBlockedMembers } from '../useBlockedMembers';

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));

const mockList = jest.fn<Promise<RpcResult<BlockedUser[]>>, [unknown, AbortSignal]>();
const mockUnblock = jest.fn<
  Promise<RpcResult<{ unblocked: boolean }>>,
  [unknown, string, AbortSignal]
>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listBlockedUsers: (client: unknown, signal: AbortSignal) => mockList(client, signal),
  unblockUser: (client: unknown, userId: string, signal: AbortSignal) =>
    mockUnblock(client, userId, signal),
}));

const MAYA: BlockedUser = {
  userId: '5b000000-0000-4000-8000-000000000001',
  displayName: 'Maya Khoury',
  blockedAt: '2026-12-20T10:00:00Z',
};
const JAD: BlockedUser = {
  userId: '5b000000-0000-4000-8000-000000000002',
  displayName: 'Jad Nassar',
  blockedAt: '2026-12-19T10:00:00Z',
};
const ok = <T,>(data: T) => ({ data, error: null }) as RpcResult<T>;
const refused = <T,>() => ({ data: null, error: { code: 'unknown', params: {} } }) as RpcResult<T>;

beforeEach(() => {
  mockList.mockReset();
  mockUnblock.mockReset();
});

describe('useBlockedMembers', () => {
  it('reads the blocked members, loading until the answer comes, as full names only', async () => {
    let answer: (value: RpcResult<BlockedUser[]>) => void = () => undefined;
    mockList.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = await renderHook(() => useBlockedMembers());
    expect(result.current.state).toEqual({ status: 'loading' });
    await act(async () => {
      answer(ok([MAYA, JAD]));
      await Promise.resolve();
    });
    expect(result.current.state).toEqual({
      status: 'ready',
      members: [
        { id: MAYA.userId, fullName: 'Maya Khoury' },
        { id: JAD.userId, fullName: 'Jad Nassar' },
      ],
    });
  });

  it('says error when the read is refused, throws, or hears nothing for 10 s; Try again reads again', async () => {
    mockList.mockResolvedValueOnce(refused());
    const { result } = await renderHook(() => useBlockedMembers());
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    let answer: (value: RpcResult<BlockedUser[]>) => void = () => undefined;
    mockList.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await act(() => {
      result.current.retry();
    });
    expect(result.current.state).toEqual({ status: 'error', retrying: true });
    await act(async () => {
      answer(ok([MAYA]));
      await Promise.resolve();
    });
    expect(result.current.state.status).toBe('ready');
    mockList.mockRejectedValueOnce(new Error('boom'));
    const thrown = await renderHook(() => useBlockedMembers());
    await waitFor(() => expect(thrown.result.current.state.status).toBe('error'));
  });

  it('aborts a read that hears nothing for 10 s', async () => {
    jest.useFakeTimers();
    let signal: AbortSignal | undefined;
    mockList.mockImplementation(
      (_client, s) =>
        new Promise((_resolve, reject) => {
          signal = s;
          s.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const { result } = await renderHook(() => useBlockedMembers());
    await act(async () => {
      jest.advanceTimersByTime(10_000);
      await Promise.resolve();
    });
    expect(signal?.aborted).toBe(true);
    expect(result.current.state.status).toBe('error');
    jest.useRealTimers();
  });

  it('unblocks one member and drops that row only', async () => {
    mockList.mockResolvedValue(ok([MAYA, JAD]));
    mockUnblock.mockResolvedValue(ok({ unblocked: true }));
    const { result } = await renderHook(() => useBlockedMembers());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    let outcome: string | null = null;
    await act(async () => {
      outcome = await result.current.unblock(MAYA.userId);
    });
    expect(outcome).toBe('unblocked');
    expect(mockUnblock).toHaveBeenCalledWith('client', MAYA.userId, expect.any(AbortSignal));
    expect(result.current.state).toEqual({
      status: 'ready',
      members: [{ id: JAD.userId, fullName: 'Jad Nassar' }],
    });
    expect(result.current.unblockingIds).toEqual([]);
  });

  it('keeps the row and says failed when unblock is refused or throws', async () => {
    mockList.mockResolvedValue(ok([MAYA]));
    const { result } = await renderHook(() => useBlockedMembers());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    mockUnblock.mockResolvedValueOnce(refused());
    let outcome: string | null = null;
    await act(async () => {
      outcome = await result.current.unblock(MAYA.userId);
    });
    expect(outcome).toBe('failed');
    mockUnblock.mockRejectedValueOnce(new Error('boom'));
    await act(async () => {
      outcome = await result.current.unblock(MAYA.userId);
    });
    expect(outcome).toBe('failed');
    expect(result.current.state).toMatchObject({ status: 'ready', members: [{ id: MAYA.userId }] });
  });

  it('marks the member being unblocked, and sends nothing for a second tap on them', async () => {
    mockList.mockResolvedValue(ok([MAYA]));
    let finish: (value: RpcResult<{ unblocked: boolean }>) => void = () => undefined;
    mockUnblock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result } = await renderHook(() => useBlockedMembers());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    let first: Promise<unknown> = Promise.resolve();
    let second: unknown = 'unset';
    await act(async () => {
      first = result.current.unblock(MAYA.userId);
      second = await result.current.unblock(MAYA.userId);
    });
    expect(second).toBeNull();
    expect(result.current.unblockingIds).toEqual([MAYA.userId]);
    await act(async () => {
      finish(ok({ unblocked: true }));
      await first;
    });
    expect(mockUnblock).toHaveBeenCalledTimes(1);
  });

  it('lets another member be unblocked while one runs', async () => {
    mockList.mockResolvedValue(ok([MAYA, JAD]));
    const finish: Record<string, (value: RpcResult<{ unblocked: boolean }>) => void> = {};
    mockUnblock.mockImplementation(
      (_client, id) => new Promise((resolve) => (finish[id] = resolve)),
    );
    const { result } = await renderHook(() => useBlockedMembers());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    let maya: Promise<unknown> = Promise.resolve();
    let jad: Promise<unknown> = Promise.resolve();
    await act(async () => {
      maya = result.current.unblock(MAYA.userId);
      jad = result.current.unblock(JAD.userId);
      await Promise.resolve();
    });
    expect(mockUnblock).toHaveBeenCalledTimes(2);
    expect(result.current.unblockingIds).toEqual([MAYA.userId, JAD.userId]);
    await act(async () => {
      finish[MAYA.userId]?.(ok({ unblocked: true }));
      finish[JAD.userId]?.(ok({ unblocked: true }));
      await Promise.all([maya, jad]);
    });
    expect(result.current.state).toEqual({ status: 'ready', members: [] });
    expect(result.current.unblockingIds).toEqual([]);
  });

  it('gives up on an Unblock that hears nothing for 10 s, so the row and the others are usable again', async () => {
    mockList.mockResolvedValue(ok([MAYA]));
    const { result } = await renderHook(() => useBlockedMembers());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    jest.useFakeTimers();
    let signal: AbortSignal | undefined;
    mockUnblock.mockImplementation(
      (_client, _id, s) =>
        new Promise((_resolve, reject) => {
          signal = s;
          s.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    let outcome: string | null = null;
    await act(async () => {
      const call = result.current.unblock(MAYA.userId).then((value) => (outcome = value));
      jest.advanceTimersByTime(10_000);
      await call;
    });
    expect(signal?.aborted).toBe(true);
    expect(outcome).toBe('failed');
    expect(result.current.unblockingIds).toEqual([]);
    jest.useRealTimers();
  });

  it('aborts an Unblock still running when the page is left, and says nothing after', async () => {
    mockList.mockResolvedValue(ok([MAYA]));
    const { result, unmount } = await renderHook(() => useBlockedMembers());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    let signal: AbortSignal | undefined;
    mockUnblock.mockImplementation(
      (_client, _id, s) =>
        new Promise((_resolve, reject) => {
          signal = s;
          s.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    let call: Promise<unknown> = Promise.resolve();
    await act(async () => {
      call = result.current.unblock(MAYA.userId);
      await Promise.resolve();
    });
    await unmount();
    expect(signal?.aborted).toBe(true);
    await expect(call).resolves.toBeNull();
  });
});
