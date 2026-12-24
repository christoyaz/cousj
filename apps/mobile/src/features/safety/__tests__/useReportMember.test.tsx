// The chat's report of a member (05 M62 as amended by S0-127; 03 §4.9 create_report, block_user; B39 part 3b):
// one create_report with the pair's conversation (the reporter's yes, since the sheet says so), one key per
// report, kept after a failure so a retry of a report that did reach the server returns it; then, only after a
// filed report and only when "Also block" was ticked, one block_user. A report that was filed is never undone by
// a block that failed. The calls are tested in @cousj/api-client and replaced here. Fictitious personas only.
import type { RpcResult } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import type { ReportSubmission } from '../index';
import { useReportMember } from '../useReportMember';

const KARIM = '3c000000-0000-4000-8000-0000000000a1';
const REPORT = '5d000000-0000-4000-8000-000000000001';

let mockKeys = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));

const mockReport = jest.fn<
  Promise<RpcResult<{ reportId: string }>>,
  [unknown, Record<string, unknown>, AbortSignal]
>();
const mockBlock = jest.fn<
  Promise<RpcResult<{ blocked: boolean }>>,
  [unknown, Record<string, unknown>, AbortSignal]
>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  createReport: (client: unknown, input: Record<string, unknown>, signal: AbortSignal) =>
    mockReport(client, input, signal),
  blockUser: (client: unknown, input: Record<string, unknown>, signal: AbortSignal) =>
    mockBlock(client, input, signal),
}));

const filed = { data: { reportId: REPORT }, error: null } as RpcResult<{ reportId: string }>;
const blocked = { data: { blocked: true }, error: null } as unknown as RpcResult<{
  blocked: boolean;
}>;
const refusal = <T,>(code: string): RpcResult<T> =>
  ({ data: null, error: { code, params: {} } }) as RpcResult<T>;

const submission = (rest: Partial<ReportSubmission> = {}): ReportSubmission => ({
  category: 'asked_for_cash_or_fare',
  note: null,
  alsoBlock: false,
  includeConversation: true,
  ...rest,
});
const setup = () => renderHook(() => useReportMember());
type Hook = Awaited<ReturnType<typeof setup>>['result'];
const send = async (result: Hook, report: ReportSubmission = submission()) => {
  let outcome: Awaited<ReturnType<Hook['current']['submit']>> = null;
  await act(async () => {
    outcome = await result.current.submit(KARIM, report);
  });
  return outcome;
};

describe('useReportMember', () => {
  beforeEach(() => {
    mockKeys = 0;
    mockReport.mockReset();
    mockBlock.mockReset();
    mockReport.mockResolvedValue(filed);
    mockBlock.mockResolvedValue(blocked);
  });

  it('files one member report from the chat with the conversation and one key, and blocks nobody', async () => {
    const { result } = await setup();
    expect(result.current.status).toBe('idle');
    expect(await send(result, submission({ note: 'He asked me for cash' }))).toBe('sent');
    expect(mockReport).toHaveBeenCalledTimes(1);
    expect(mockReport.mock.calls[0]?.[1]).toEqual({
      targetKind: 'member',
      targetId: KARIM,
      category: 'asked_for_cash_or_fare',
      source: 'chat',
      note: 'He asked me for cash',
      includeConversation: true,
      clientRequestId: '00000001-0000-4000-8000-000000000000',
    });
    expect(mockBlock).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });

  it('files the report as coming from the profile when the person card opened it', async () => {
    mockReport.mockResolvedValue(filed);
    const { result } = await renderHook(() => useReportMember('profile'));
    await send(result, submission({ includeConversation: false }));
    expect(mockReport.mock.calls[0]?.[1]).toMatchObject({ source: 'profile' });
  });

  it('leaves the conversation out when the reporter unticked it', async () => {
    const { result } = await setup();
    await send(result, submission({ includeConversation: false }));
    expect(mockReport.mock.calls[0]?.[1]['includeConversation']).toBe(false);
  });

  it('sends no note when there is none (null becomes absent, never an empty text)', async () => {
    const { result } = await setup();
    await send(result);
    expect(mockReport.mock.calls[0]?.[1]).not.toHaveProperty('note', '');
    expect(mockReport.mock.calls[0]?.[1]['note']).toBeUndefined();
  });

  it('blocks after a filed report when "Also block" was ticked, with its own key', async () => {
    const { result } = await setup();
    expect(await send(result, submission({ alsoBlock: true }))).toBe('sent_blocked');
    expect(mockBlock.mock.calls[0]?.[1]).toEqual({
      userId: KARIM,
      clientRequestId: '00000002-0000-4000-8000-000000000000',
    });
    expect(mockReport.mock.invocationCallOrder[0]).toBeLessThan(
      mockBlock.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('never blocks when the report was not filed', async () => {
    mockReport.mockResolvedValue(refusal('not_found'));
    const { result } = await setup();
    expect(await send(result, submission({ alsoBlock: true }))).toBe('failed');
    expect(mockBlock).not.toHaveBeenCalled();
    expect(result.current.status).toBe('error');
  });

  it('keeps a filed report when the block failed, and says so', async () => {
    mockBlock.mockResolvedValue(refusal('network'));
    const { result } = await setup();
    expect(await send(result, submission({ alsoBlock: true }))).toBe('sent_block_failed');
    expect(result.current.status).toBe('idle');
  });

  it('shows the daily limit as rate_limited and any other refusal as error', async () => {
    mockReport.mockResolvedValueOnce(refusal('rate_limited'));
    const { result } = await setup();
    expect(await send(result)).toBe('failed');
    expect(result.current.status).toBe('rate_limited');
    mockReport.mockResolvedValueOnce(refusal('network'));
    await send(result);
    expect(result.current.status).toBe('error');
  });

  it('treats a thrown call as an error, never as a filed report', async () => {
    mockReport.mockRejectedValueOnce(new Error('boom'));
    const { result } = await setup();
    expect(await send(result, submission({ alsoBlock: true }))).toBe('failed');
    expect(result.current.status).toBe('error');
    expect(mockBlock).not.toHaveBeenCalled();
  });

  it('retries the same report under the same key, and a new report under a new one', async () => {
    mockReport.mockResolvedValueOnce(refusal('network'));
    const { result } = await setup();
    await send(result, submission({ note: 'a' }));
    await send(result, submission({ note: 'a' }));
    expect(mockReport.mock.calls[0]?.[1]['clientRequestId']).toBe(
      mockReport.mock.calls[1]?.[1]['clientRequestId'],
    );
    await send(result, submission({ note: 'a' }));
    expect(mockReport.mock.calls[2]?.[1]['clientRequestId']).not.toBe(
      mockReport.mock.calls[1]?.[1]['clientRequestId'],
    );
  });

  it('takes a new key when the reporter changes the attach choice after a failure (the server hashes it)', async () => {
    mockReport.mockResolvedValueOnce(refusal('network'));
    const { result } = await setup();
    await send(result, submission({ includeConversation: true }));
    mockReport.mockResolvedValueOnce(refusal('network'));
    await send(result, submission({ includeConversation: false }));
    await send(result, submission({ includeConversation: false }));
    const keys = mockReport.mock.calls.map((call) => call[1]['clientRequestId']);
    expect(keys[1]).not.toBe(keys[0]);
    expect(keys[2]).toBe(keys[1]);
  });

  it('ignores a second tap while one is running', async () => {
    let release: (value: RpcResult<{ reportId: string }>) => void = () => undefined;
    mockReport.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { result } = await setup();
    let first: Promise<unknown> = Promise.resolve();
    await act(() => {
      first = result.current.submit(KARIM, submission());
    });
    expect(result.current.status).toBe('sending');
    let second: unknown = 'unset';
    await act(async () => {
      second = await result.current.submit(KARIM, submission());
    });
    expect(second).toBeNull();
    await act(async () => {
      release(filed);
      await first;
    });
    expect(mockReport).toHaveBeenCalledTimes(1);
  });

  it('files no second report while the block of the first still runs', async () => {
    let release: (value: RpcResult<{ blocked: boolean }>) => void = () => undefined;
    mockBlock.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { result } = await setup();
    let first: Promise<unknown> = Promise.resolve();
    await act(() => {
      first = result.current.submit(KARIM, submission({ alsoBlock: true }));
    });
    expect(mockBlock).toHaveBeenCalledTimes(1);
    let second: unknown = 'unset';
    await act(async () => {
      second = await result.current.submit(KARIM, submission({ alsoBlock: true }));
    });
    expect(second).toBeNull();
    await act(async () => {
      release(blocked);
      await first;
    });
    expect(mockReport).toHaveBeenCalledTimes(1);
  });

  it('answers null, and shows nothing, when the screen goes while the block runs', async () => {
    mockBlock.mockImplementationOnce(
      (_client, _input, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const { result, unmount } = await setup();
    let first: Promise<unknown> = Promise.resolve();
    await act(() => {
      first = result.current.submit(KARIM, submission({ alsoBlock: true }));
    });
    await unmount();
    await expect(first).resolves.toBeNull();
  });

  it('clears a failure on reset', async () => {
    mockReport.mockResolvedValueOnce(refusal('network'));
    const { result } = await setup();
    await send(result);
    expect(result.current.status).toBe('error');
    await act(() => result.current.reset());
    expect(result.current.status).toBe('idle');
  });

  it('files a report of one message, named by its id, from the chat (05 M42)', async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.submit(KARIM, submission(), '12');
    });
    expect(mockReport.mock.calls[0]?.[1]).toMatchObject({
      targetKind: 'message',
      targetId: '12',
      source: 'chat',
      includeConversation: true,
    });
  });

  it('gives a report of another message its own key, and blocks the member, not the message', async () => {
    mockReport.mockResolvedValue(refusal('unknown'));
    const { result } = await setup();
    await act(async () => {
      await result.current.submit(KARIM, submission(), '12');
    });
    await act(async () => {
      await result.current.submit(KARIM, submission(), '13');
    });
    expect(mockReport.mock.calls[1]?.[1]).not.toMatchObject({
      clientRequestId: mockReport.mock.calls[0]?.[1].clientRequestId,
    });
    mockReport.mockResolvedValue(filed);
    await act(async () => {
      await result.current.submit(KARIM, submission({ alsoBlock: true }), '13');
    });
    expect(mockBlock.mock.calls[0]?.[1]).toMatchObject({ userId: KARIM });
  });
});
