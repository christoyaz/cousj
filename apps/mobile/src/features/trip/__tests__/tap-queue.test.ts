// The arrival taps made without network (05 §9.1; B47): kept in memory, sent in order when the network is
// back and every 10 s, with the event id of the tap; a refusal is kept for its trip; a sign-out empties it.
import { act, renderHook } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { TAP_RETRY_MS, clearTapQueue, queueTap, useTapQueue } from '../tap-queue';

let mockGone: () => void = () => undefined;
const mockStop = jest.fn();
jest.mock('../../live/live-account', () => ({
  watchSignedIn: (onGone: () => void) => {
    mockGone = onGone;
    return { stop: mockStop };
  },
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

type Outcome = { error: { code: string; params: object } | null };
const sent: Outcome = { error: null };
const lost: Outcome = { error: { code: 'network', params: {} } };
const slow: Outcome = { error: { code: 'timeout', params: {} } };
const refused: Outcome = { error: { code: 'invalid_state', params: { state: 'completed' } } };

const tap = (key: string, send: (signal: AbortSignal) => Promise<unknown>, tripId = 't1') =>
  queueTap({ key, tripId, send: send as never });
const answers = (...list: Outcome[]) => {
  const send = jest.fn<Promise<Outcome>, [AbortSignal]>();
  for (const one of list) send.mockResolvedValueOnce(one);
  return send;
};
const later = () => act(() => jest.advanceTimersByTimeAsync(TAP_RETRY_MS));
const view = async (tripId = 't1') => (await renderHook(() => useTapQueue(tripId))).result;

beforeEach(() => {
  jest.useFakeTimers();
  mockStop.mockClear();
});
afterEach(() => {
  clearTapQueue();
  resetConnection();
  jest.useRealTimers();
});

describe('the queue of arrival taps', () => {
  it('waits, then sends every 10 s until it gets through, and counts the delivery', async () => {
    const send = answers(lost, slow, sent);
    const state = await view();
    await act(() => tap('t1:arrived', send));
    expect(state.current).toEqual({ waiting: true, refused: null, delivered: 0 });
    expect(send).not.toHaveBeenCalled();
    await later();
    await later();
    await later();
    expect(send).toHaveBeenCalledTimes(3);
    expect(state.current).toEqual({ waiting: false, refused: null, delivered: 1 });
    await later();
    expect(send).toHaveBeenCalledTimes(3);
    expect(mockStop).toHaveBeenCalled();
  });

  it('sends at once when the network is back', async () => {
    const send = answers(sent);
    await act(() => setConnection({ offline: true }));
    await act(() => tap('t1:arrived', send));
    await act(() => setConnection({ offline: false }));
    await act(() => jest.advanceTimersByTimeAsync(0));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the order: nothing is sent past a tap still without network', async () => {
    const first = answers(lost, sent);
    const second = answers(sent);
    await act(() => tap('t1:absent:b1', first));
    await act(() => tap('t1:arrived', second));
    await later();
    expect(second).not.toHaveBeenCalled();
    await later();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('holds one of each tap: the first one stands', async () => {
    const first = answers(sent);
    const again = answers(sent);
    await act(() => tap('t1:arrived', first));
    await act(() => tap('t1:arrived', again));
    await later();
    expect(first).toHaveBeenCalledTimes(1);
    expect(again).not.toHaveBeenCalled();
  });

  it('keeps a refusal for its trip only, and drops the tap', async () => {
    const send = answers(refused);
    const mine = await view('t1');
    const other = await view('t2');
    await act(() => tap('t1:arrived', send));
    await later();
    expect(mine.current).toEqual({ waiting: false, refused: refused.error, delivered: 0 });
    expect(other.current).toEqual({ waiting: false, refused: null, delivered: 0 });
    await later();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('takes a send that throws for no network, and gives each send 10 s', async () => {
    const send = jest
      .fn<Promise<Outcome>, [AbortSignal]>()
      .mockRejectedValueOnce(new Error('closed'))
      .mockImplementationOnce(
        (signal) => new Promise((resolve) => signal.addEventListener('abort', () => resolve(slow))),
      )
      .mockResolvedValueOnce(sent);
    const state = await view();
    await act(() => tap('t1:arrived', send));
    await later();
    await later();
    await later();
    await later();
    expect(send).toHaveBeenCalledTimes(3);
    expect(state.current.waiting).toBe(false);
  });

  it("a sign-out empties it: nothing goes out under another member's session", async () => {
    const send = answers(sent);
    const state = await view();
    await act(() => tap('t1:arrived', send));
    await act(() => mockGone());
    await later();
    expect(send).not.toHaveBeenCalled();
    expect(state.current).toEqual({ waiting: false, refused: null, delivered: 0 });
  });

  it('drops the answer of a send that a sign-out overtook', async () => {
    let answer: (outcome: Outcome) => void = () => undefined;
    const send = jest.fn(() => new Promise<Outcome>((resolve) => void (answer = resolve)));
    const state = await view();
    await act(() => tap('t1:arrived', send));
    await later();
    await act(() => mockGone());
    await act(() => {
      answer(refused);
      return Promise.resolve();
    });
    expect(state.current).toEqual({ waiting: false, refused: null, delivered: 0 });
  });
});
