// The arrival taps (05 §9.1; B47): sent at once in the order tapped; without network they are kept in memory and
// sent when it is back and every 10 s, with the event id of the tap; a refusal is kept for its trip and takes a
// queued trip-wide Arrived with it; a sign-out empties it.
import { act, renderHook } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import {
  TAP_RETRY_MS,
  clearTapQueue,
  queueTap,
  tapsWaiting,
  useTapQueue,
  withdrawTap,
} from '../tap-queue';

let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${String((mockIds += 1))}` }));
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

type Send = (eventId: string, signal: AbortSignal) => Promise<unknown>;
const tap = (key: string, send: Send, tripId = 't1', wholeTrip = false) =>
  queueTap({ key, tripId, wholeTrip, send: send as never });
const answers = (...list: Outcome[]) => {
  const send = jest.fn<Promise<Outcome>, [string, AbortSignal]>();
  for (const one of list) send.mockResolvedValueOnce(one);
  return send;
};
const later = () => act(() => jest.advanceTimersByTimeAsync(TAP_RETRY_MS));
const soon = () => act(() => jest.advanceTimersByTimeAsync(0));
const idle = { sending: false, waiting: false, refused: null, refusedQuiet: false, delivered: 0 };
const view = async (tripId = 't1') => (await renderHook(() => useTapQueue(tripId))).result;

beforeEach(() => {
  jest.useFakeTimers();
  mockStop.mockClear();
  mockIds = 0;
});
afterEach(() => {
  clearTapQueue();
  resetConnection();
  jest.useRealTimers();
});

describe('the queue of arrival taps', () => {
  it('sends at once, and says sending, not waiting, until it hears nothing', async () => {
    let answer: (outcome: Outcome) => void = () => undefined;
    const send = jest.fn(() => new Promise<Outcome>((resolve) => void (answer = resolve)));
    const state = await view();
    await act(() => tap('t1:arrived', send));
    expect(send).toHaveBeenCalledTimes(1);
    expect(state.current).toEqual({ ...idle, sending: true });
    await act(() => answer(lost));
    await soon();
    expect(state.current).toEqual({ ...idle, waiting: true });
  });

  it('waits, then sends every 10 s until it gets through, with one event id', async () => {
    const send = answers(lost, slow, sent);
    const state = await view();
    await act(() => tap('t1:arrived', send));
    await soon();
    await later();
    await later();
    expect(send.mock.calls.map(([id]) => id)).toEqual(['id-1', 'id-1', 'id-1']);
    expect(state.current).toEqual({ ...idle, delivered: 1 });
    await later();
    expect(send).toHaveBeenCalledTimes(3);
    expect(mockStop).toHaveBeenCalled();
  });

  it('sends again at once when the network is back', async () => {
    const send = answers(lost, sent);
    await act(() => tap('t1:arrived', send));
    await soon();
    await act(() => setConnection({ offline: true }));
    await act(() => setConnection({ offline: false }));
    await soon();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('keeps the order: nothing is sent past a tap still without network', async () => {
    const first = answers(lost, sent);
    const second = answers(sent);
    await act(() => tap('t1:absent:b1', first));
    await soon();
    await act(() => tap('t1:arrived', second));
    await soon();
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first.mock.invocationCallOrder[1]).toBeLessThan(second.mock.invocationCallOrder[0] ?? 0);
  });

  it('holds one of each tap: the first one stands, and a second tap tries it at once', async () => {
    const first = answers(lost, sent);
    const again = answers(sent);
    await act(() => tap('t1:arrived', first));
    await soon();
    await act(() => tap('t1:arrived', again));
    await soon();
    expect(first).toHaveBeenCalledTimes(2);
    expect(again).not.toHaveBeenCalled();
  });

  it('keeps a refusal for its trip only, and the same tap asked again keeps its id', async () => {
    const send = answers(refused, sent, sent);
    const mine = await view('t1');
    const other = await view('t2');
    await act(() => tap('t1:arrived', send));
    await soon();
    expect(mine.current).toEqual({ ...idle, refused: refused.error });
    expect(other.current).toEqual(idle);
    await later();
    expect(send).toHaveBeenCalledTimes(1);
    await act(() => tap('t1:arrived', send));
    await soon();
    await act(() => tap('t1:arrived', send));
    await soon();
    expect(send.mock.calls.map(([id]) => id)).toEqual(['id-1', 'id-1', 'id-2']);
  });

  it('a refused tap takes the trip-wide Arrived behind it, and no other tap', async () => {
    const absent = answers(lost, lost, lost, refused);
    const arrived = answers(sent);
    const next = answers(sent);
    await act(() => tap('t1:absent:b1', absent));
    await soon();
    await act(() => tap('t1:absent:b2', next));
    await act(() => tap('t1:arrived', arrived, 't1', true));
    await soon();
    await later();
    expect(next).toHaveBeenCalledTimes(1);
    expect(arrived).not.toHaveBeenCalled();
    expect(tapsWaiting('t1')).toBe(false);
  });

  it('withdraws a waiting tap', async () => {
    const send = answers(lost, sent);
    const state = await view();
    await act(() => tap('t1:absent:b1', send));
    await soon();
    await act(() => withdrawTap('t1:absent:b1'));
    await later();
    expect(send).toHaveBeenCalledTimes(1);
    expect(state.current).toEqual(idle);
    expect(mockStop).toHaveBeenCalled();
  });

  it('a tap withdrawn while it is on its way takes nothing with it, and keeps its id', async () => {
    let answer: (outcome: Outcome) => void = () => undefined;
    const absent = jest
      .fn<Promise<Outcome>, [string, AbortSignal]>()
      .mockImplementationOnce(() => new Promise((resolve) => void (answer = resolve)))
      .mockResolvedValue(sent);
    const arrived = answers(sent);
    const state = await view();
    await act(() => tap('t1:absent:b1', absent));
    await act(() => tap('t1:arrived', arrived, 't1', true));
    await act(() => withdrawTap('t1:absent:b1'));
    await act(() => answer(refused));
    await soon();
    expect(arrived).toHaveBeenCalledTimes(1);
    expect(state.current.refused).toBeNull();
    await act(() => tap('t1:absent:b1', absent));
    await soon();
    expect(absent.mock.calls.map(([id]) => id)).toEqual(['id-1', 'id-1']);
  });

  it('takes a send that throws for no network, and gives each send 10 s', async () => {
    const send = jest
      .fn<Promise<Outcome>, [string, AbortSignal]>()
      .mockRejectedValueOnce(new Error('closed'))
      .mockImplementationOnce(
        (_id, signal) =>
          new Promise((resolve) => signal.addEventListener('abort', () => resolve(slow))),
      )
      .mockResolvedValueOnce(sent);
    const state = await view();
    await act(() => tap('t1:arrived', send));
    await soon();
    await later();
    await later();
    await later();
    expect(send).toHaveBeenCalledTimes(3);
    expect(state.current.waiting).toBe(false);
  });

  it("a sign-out empties it: nothing goes out under another member's session", async () => {
    const send = answers(lost, sent);
    const state = await view();
    await act(() => tap('t1:arrived', send));
    await soon();
    await act(() => mockGone());
    await later();
    expect(send).toHaveBeenCalledTimes(1);
    expect(state.current).toEqual(idle);
  });

  it('drops the answer of a send that a sign-out overtook', async () => {
    let answer: (outcome: Outcome) => void = () => undefined;
    const send = jest.fn(() => new Promise<Outcome>((resolve) => void (answer = resolve)));
    const state = await view();
    await act(() => tap('t1:arrived', send));
    await soon();
    await act(() => mockGone());
    await act(() => {
      answer(refused);
      return Promise.resolve();
    });
    expect(state.current).toEqual(idle);
  });
});
