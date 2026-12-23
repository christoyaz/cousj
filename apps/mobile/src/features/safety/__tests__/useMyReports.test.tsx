// M62b's read (05 M62b; 03 `list_my_reports`; B39): the caller's own reports read when the page opens under
// 05 §4.4's 10 s, as rows of category, status and the date sent and nothing else (never the target, the note or the
// outcome). A refusal, a thrown call or 10 s of silence is an error; retry() reads again, the error showing as
// `retrying` until the new answer comes. A read left behind is aborted. The call is replaced here.
import type { MyReport, RpcResult } from '@cousj/api-client';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useMyReports } from '../useMyReports';

jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));

const mockList = jest.fn<Promise<RpcResult<MyReport[]>>, [unknown, AbortSignal]>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listMyReports: (client: unknown, signal: AbortSignal) => mockList(client, signal),
}));

const REPORT: MyReport = {
  id: '5b000000-0000-4000-8000-0000000000a1',
  targetKind: 'member',
  category: 'harassment',
  source: 'profile',
  status: 'in_review',
  createdAt: '2026-12-20T10:00:00Z',
  closedAt: null,
};
const ok = (data: MyReport[]) => ({ data, error: null }) as RpcResult<MyReport[]>;
const refused = { data: null, error: { code: 'unknown', params: {} } } as RpcResult<MyReport[]>;

beforeEach(() => mockList.mockReset());

describe('useMyReports', () => {
  it('reads the reports, loading until the answer comes, as category, status and date only', async () => {
    let answer: (value: RpcResult<MyReport[]>) => void = () => undefined;
    mockList.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = await renderHook(() => useMyReports());
    expect(result.current.state).toEqual({ status: 'loading' });
    await act(async () => {
      answer(ok([REPORT]));
      await Promise.resolve();
    });
    expect(mockList).toHaveBeenCalledWith('client', expect.any(AbortSignal));
    expect(result.current.state).toEqual({
      status: 'ready',
      reports: [
        {
          id: REPORT.id,
          category: 'harassment',
          status: 'in_review',
          createdAt: '2026-12-20T10:00:00Z',
        },
      ],
    });
  });

  it('says ready with no reports when there are none', async () => {
    mockList.mockResolvedValue(ok([]));
    const { result } = await renderHook(() => useMyReports());
    await waitFor(() => expect(result.current.state).toEqual({ status: 'ready', reports: [] }));
  });

  it('says error when the read is refused or throws; Try again reads again', async () => {
    mockList.mockResolvedValueOnce(refused);
    const { result } = await renderHook(() => useMyReports());
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    let answer: (value: RpcResult<MyReport[]>) => void = () => undefined;
    mockList.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await act(() => {
      result.current.retry();
    });
    expect(result.current.state).toEqual({ status: 'error', retrying: true });
    await act(async () => {
      answer(ok([REPORT]));
      await Promise.resolve();
    });
    expect(result.current.state.status).toBe('ready');
    mockList.mockRejectedValueOnce(new Error('boom'));
    const thrown = await renderHook(() => useMyReports());
    await waitFor(() => expect(thrown.result.current.state.status).toBe('error'));
  });

  it('aborts a read that hears nothing for 10 s, and one still running when the page is left', async () => {
    jest.useFakeTimers();
    const signals: AbortSignal[] = [];
    mockList.mockImplementation(
      (_client, signal) =>
        new Promise((_resolve, reject) => {
          signals.push(signal);
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const { result } = await renderHook(() => useMyReports());
    await act(async () => {
      jest.advanceTimersByTime(9_999);
      await Promise.resolve();
    });
    expect(signals[0]?.aborted).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(signals[0]?.aborted).toBe(true);
    expect(result.current.state.status).toBe('error');
    const second = await renderHook(() => useMyReports());
    await second.unmount();
    expect(signals[1]?.aborted).toBe(true);
    jest.useRealTimers();
  });
});
