// useTrip keeps the last loaded trip when a later read fails (05 M36 States S-OFF, 9.1): the trip day does not lose
// its stops, its pickup code and its buttons to a full-page error because one re-read got no answer.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useTrip } from '../useTrip';

const mockGetTrip = jest.fn();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  getTrip: () => mockGetTrip() as unknown,
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const TRIP_ID = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const TRIP = { relation: 'passenger', id: TRIP_ID };

async function loaded(options: { keepOnFailure?: boolean } = { keepOnFailure: true }) {
  mockGetTrip.mockResolvedValueOnce({ data: TRIP, error: null });
  const hook = await renderHook(() => useTrip(TRIP_ID, options));
  await waitFor(() => expect(hook.result.current.query.status).toBe('ready'));
  return hook;
}

async function reread(result: { current: ReturnType<typeof useTrip> }) {
  await act(async () => {
    result.current.refetch();
    await Promise.resolve();
  });
}

describe('useTrip re-reads', () => {
  beforeEach(() => mockGetTrip.mockReset());

  it('says the shown trip is not fresh, until a read answers again', async () => {
    const { result } = await loaded();
    expect(result.current.stale).toBe(false);
    mockGetTrip.mockResolvedValueOnce({ data: null, error: { code: 'timeout', params: {} } });
    await reread(result);
    await waitFor(() => expect(result.current.stale).toBe(true));
    mockGetTrip.mockResolvedValueOnce({ data: TRIP, error: null });
    await reread(result);
    await waitFor(() => expect(result.current.stale).toBe(false));
  });

  it("reload (after the member's own write) shows a read that got no answer, with a way to try again", async () => {
    const { result } = await loaded();
    mockGetTrip.mockResolvedValueOnce({ data: null, error: { code: 'network', params: {} } });
    await act(async () => {
      result.current.reload();
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.query.status).toBe('error'));
    expect(result.current.stale).toBe(false);
    // The next background read keeps what is shown again.
    mockGetTrip.mockResolvedValueOnce({ data: TRIP, error: null });
    await reread(result);
    await waitFor(() => expect(result.current.query.status).toBe('ready'));
    mockGetTrip.mockResolvedValueOnce({ data: null, error: { code: 'network', params: {} } });
    await reread(result);
    await waitFor(() => expect(result.current.stale).toBe(true));
    expect(result.current.query.status).toBe('ready');
  });

  it('shows a refusal of the server, also with a trip loaded (a member suspended meanwhile)', async () => {
    const { result } = await loaded();
    mockGetTrip.mockResolvedValueOnce({
      data: null,
      error: { code: 'account_inactive', params: {} },
    });
    await reread(result);
    await waitFor(() => expect(result.current.query.status).toBe('error'));
    expect(result.current.stale).toBe(false);
  });

  it('keeps nothing unless asked: the other screens still show the error of a re-read', async () => {
    const { result } = await loaded({});
    mockGetTrip.mockResolvedValueOnce({ data: null, error: { code: 'network', params: {} } });
    await reread(result);
    await waitFor(() => expect(result.current.query.status).toBe('error'));
  });

  it('never shows the loaded trip under another trip id', async () => {
    mockGetTrip.mockResolvedValueOnce({ data: TRIP, error: null });
    const hook = await renderHook((id: string) => useTrip(id, { keepOnFailure: true }), {
      initialProps: TRIP_ID,
    });
    await waitFor(() => expect(hook.result.current.query.status).toBe('ready'));
    mockGetTrip.mockResolvedValueOnce({ data: null, error: { code: 'network', params: {} } });
    await hook.rerender('0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d');
    expect(hook.result.current.query.status).not.toBe('ready');
    await waitFor(() => expect(hook.result.current.query.status).toBe('error'));
  });

  it('keeps the loaded trip when a re-read gets no answer', async () => {
    const { result } = await loaded();
    mockGetTrip.mockResolvedValueOnce({ data: null, error: { code: 'network', params: {} } });
    await reread(result);
    expect(mockGetTrip).toHaveBeenCalledTimes(2);
    expect(result.current.query).toEqual({ status: 'ready', trip: TRIP });
  });

  it('keeps it when the read itself throws, and shows a newer answer after', async () => {
    const { result } = await loaded();
    mockGetTrip.mockRejectedValueOnce(new Error('offline'));
    await reread(result);
    expect(result.current.query).toEqual({ status: 'ready', trip: TRIP });
    const newer = { relation: 'passenger', id: TRIP_ID, status: 'in_progress' };
    mockGetTrip.mockResolvedValueOnce({ data: newer, error: null });
    await reread(result);
    await waitFor(() => expect(result.current.query).toEqual({ status: 'ready', trip: newer }));
  });

  it('still says not found when the trip is gone (the server answered)', async () => {
    const { result } = await loaded();
    mockGetTrip.mockResolvedValueOnce({ data: null, error: { code: 'not_found', params: {} } });
    await reread(result);
    await waitFor(() => expect(result.current.query.status).toBe('notFound'));
  });

  it('shows the error of a first read, with nothing loaded to keep', async () => {
    mockGetTrip.mockResolvedValueOnce({ data: null, error: { code: 'network', params: {} } });
    const { result } = await renderHook(() => useTrip(TRIP_ID));
    await waitFor(() => expect(result.current.query.status).toBe('error'));
  });
});
