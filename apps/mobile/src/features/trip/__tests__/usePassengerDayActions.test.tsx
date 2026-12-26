// The booked passenger's trip-day taps (05 M36 "Passenger actions"; 03 §4.7): I'm on board, Driver didn't come and
// I've arrived each send one call and one client event id (kept after a failure, new after a success) and read the
// trip again; a refused tap shows its opening time; a quick reply is a chat message to the trip's conversation.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { clearTapQueue } from '../tap-queue';
import { usePassengerDayActions } from '../usePassengerDayActions';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown> };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Answer;
let mockKeys = 0;
let mockThrows = false;

jest.mock('../../live/live-account', () => ({ watchSignedIn: () => ({ stop: () => undefined }) }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        mockCalls.push({ name, args });
        if (mockThrows && name !== 'list_conversations') return Promise.reject(new Error('closed'));
        return Promise.resolve(mockRespond({ name, args }));
      },
    }),
  }),
}));

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const CONVERSATION = '7a7a7a7a-1111-4222-8333-444444444444';
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const offline: Answer = {
  data: null,
  error: { message: 'TypeError: Network request failed' },
  status: 0,
};
const thread = (tripId: string, role = 'passenger') => ({
  id: CONVERSATION,
  role,
  other_member: {
    id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
    first_name: 'Maya',
    last_name: 'Khoury',
    verified: true,
  },
  trip: {
    id: tripId,
    status: 'boarding',
    direction: 'to_campus',
    campus: { id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a', code: 'CST', short_name: 'CST' },
    departure_at: '2026-12-18T07:25:00+02:00',
  },
  last_message: null,
  unread_count: 0,
  state: 'open',
  opened_at: '2026-12-18T06:00:00+02:00',
  read_only_at: '2026-12-18T09:00:00+02:00',
  purge_after: '2027-01-16T08:00:00+00:00',
  other_read_at: null,
});
const boarded = ok({
  booking_id: BOOKING,
  status: 'boarded',
  boarded_at: '2026-12-18T07:30:00+02:00',
});

const setup = async (threads: unknown[] = [thread(TRIP)]) => {
  const onChanged = jest.fn();
  const previous = mockRespond;
  mockRespond = (call) => (call.name === 'list_conversations' ? ok(threads) : previous(call));
  const hook = await renderHook(() => usePassengerDayActions(TRIP, BOOKING, onChanged));
  return { onChanged, result: hook.result };
};
const calls = (name: string) => mockCalls.filter((c) => c.name === name);

beforeEach(() => {
  clearTapQueue();
  resetConnection();
  mockCalls.length = 0;
  mockKeys = 0;
  mockThrows = false;
  mockRespond = () => boarded;
});

describe('usePassengerDayActions', () => {
  it("« I'm on board » sends mark_boarded for the booking and reads the trip again", async () => {
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.boarded();
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(calls('mark_boarded')).toEqual([
      {
        name: 'mark_boarded',
        args: { p_booking_id: BOOKING, p_client_event_id: '00000001-0000-4000-8000-000000000000' },
      },
    ]);
  });

  it('keeps the event id after a failed send and takes a new one after a success', async () => {
    const { onChanged, result } = await setup();
    mockRespond = () => offline;
    await act(() => {
      result.current.boarded();
    });
    await waitFor(() => expect(result.current.notice).not.toBeNull());
    expect(onChanged).not.toHaveBeenCalled();
    mockRespond = () => boarded;
    await act(() => {
      result.current.boarded();
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    await act(() => {
      result.current.boarded();
    });
    await waitFor(() => expect(calls('mark_boarded')).toHaveLength(3));
    expect(calls('mark_boarded').map((c) => c.args['p_client_event_id'])).toEqual([
      '00000001-0000-4000-8000-000000000000',
      '00000001-0000-4000-8000-000000000000',
      '00000002-0000-4000-8000-000000000000',
    ]);
  });

  it("shows the server's opening time when « Driver didn't come » is refused as too early", async () => {
    const { onChanged, result } = await setup();
    mockRespond = () => ({
      data: null,
      error: {
        code: 'PT409',
        message: 'too_early',
        details: JSON.stringify({ opens_at: '2026-12-18T07:56:00+02:00' }),
      },
      status: 409,
    });
    await act(() => {
      result.current.driverNoShow();
    });
    await waitFor(() =>
      expect(result.current.notice).toEqual({
        kind: 'error',
        key: 'tripday.tooEarly',
        params: { time: '07:56' },
      }),
    );
    expect(calls('report_driver_no_show')[0]?.args).toEqual({
      p_booking_id: BOOKING,
      p_client_event_id: '00000001-0000-4000-8000-000000000000',
    });
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("« I've arrived » sends the booking, an event id and the device's time", async () => {
    const { onChanged, result } = await setup();
    mockRespond = () =>
      ok({ booking_id: BOOKING, status: 'completed', trip_status: 'arrived', release_at: null });
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(calls('confirm_arrival')[0]?.args).toMatchObject({
      p_booking_id: BOOKING,
      p_client_event_id: '00000001-0000-4000-8000-000000000000',
    });
    expect(typeof calls('confirm_arrival')[0]?.args['p_client_ts']).toBe('string');
  });

  it("a trip the driver never started: « I've arrived » says why and reads the trip again", async () => {
    const { onChanged, result } = await setup();
    mockRespond = () => ({
      data: null,
      error: {
        code: 'PT409',
        message: 'invalid_state',
        details: JSON.stringify({ state: 'confirmed', rule: 'driver_not_started' }),
        hint: 'errors.invalid_state',
      },
      status: 409,
    });
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() =>
      expect(result.current.notice).toEqual({
        kind: 'error',
        key: 'errors.invalid_state.driver_not_started',
        params: {},
      }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it("a quick reply goes to this trip's conversation, and does not read the trip again", async () => {
    const { onChanged, result } = await setup();
    await waitFor(() => expect(result.current.conversationId).toBe(CONVERSATION));
    mockRespond = () => ok({ message_id: 1, created_at: '2026-12-18T07:00:00+02:00' });
    await act(() => {
      result.current.quickReply('running_5_late');
    });
    await waitFor(() => expect(calls('send_message')).toHaveLength(1));
    expect(calls('send_message')[0]?.args).toMatchObject({
      p_conversation_id: CONVERSATION,
      p_quick_reply: 'running_5_late',
    });
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('finds no conversation of another trip, and then sends no quick reply', async () => {
    const { result } = await setup([thread('11111111-2222-4333-8444-555555555555')]);
    await waitFor(() => expect(calls('list_conversations')).toHaveLength(1));
    expect(result.current.conversationId).toBeNull();
    await act(() => {
      result.current.quickReply('on_my_way');
    });
    expect(calls('send_message')).toHaveLength(0);
  });

  it('shows a network notice when a call is lost, and reads nothing again', async () => {
    const { onChanged, result } = await setup();
    mockThrows = true;
    await act(() => {
      result.current.boarded();
    });
    await waitFor(() =>
      expect(result.current.notice).toEqual(expect.objectContaining({ kind: 'error' })),
    );
    expect(result.current.notice).toEqual({ kind: 'error', key: 'errors.network', params: {} });
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("does not take the trip's conversation as the driver's side", async () => {
    const { result } = await setup([thread(TRIP, 'driver')]);
    await waitFor(() => expect(calls('list_conversations')).toHaveLength(1));
    expect(result.current.conversationId).toBeNull();
  });
});

describe('arrival taps without network (05 §9.1)', () => {
  const backOnline = () =>
    act(async () => {
      setConnection({ offline: true });
      setConnection({ offline: false });
      await Promise.resolve();
    });
  const willSend = { kind: 'error', key: 'tripday.willSend', params: {} };

  const completed = {
    booking_id: BOOKING,
    status: 'completed',
    trip_status: 'arrived',
    release_at: null,
  };
  const noShow = { booking_id: BOOKING, status: 'no_show', outcome: 'no_show' };

  it.each([
    ['arrived', 'confirm_arrival', completed],
    ['driverNoShow', 'report_driver_no_show', noShow],
  ] as const)(
    'keeps %s and sends it when the network is back, with its id',
    async (tap, rpc, done) => {
      const { onChanged, result } = await setup();
      mockRespond = () => offline;
      await act(() => {
        result.current[tap]();
      });
      await waitFor(() => expect(result.current.notice).toEqual(willSend));
      expect(onChanged).not.toHaveBeenCalled();
      mockRespond = () => ok(done);
      await backOnline();
      await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
      expect(result.current.notice).toBeNull();
      const sent = calls(rpc);
      expect(sent).toHaveLength(2);
      expect(sent[1]?.args).toEqual(sent[0]?.args);
    },
  );

  it('says why a kept tap was refused', async () => {
    const { result } = await setup();
    mockThrows = true;
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() => expect(result.current.notice).toEqual(willSend));
    mockThrows = false;
    mockRespond = () => ({
      data: null,
      error: { code: 'PT409', message: 'invalid_state', details: '{}' },
      status: 409,
    });
    await backOnline();
    await waitFor(() => expect(result.current.notice).not.toEqual(willSend));
    expect(result.current.notice).toEqual(expect.objectContaining({ kind: 'error' }));
  });

  it('a kept tap refused later shows over the waiting line, with a quick reply queued behind it', async () => {
    const { result } = await setup();
    mockThrows = true;
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() => expect(result.current.notice).toEqual(willSend));
    await act(() => {
      result.current.quickReply('on_my_way');
    });
    // the quick reply waits for the network like the arrival tap: one waiting line for both
    const lost = willSend;
    expect(result.current.notice).toEqual(lost);
    mockThrows = false;
    mockRespond = () => ({
      data: null,
      error: { code: 'PT409', message: 'invalid_state', details: '{}' },
      status: 409,
    });
    await backOnline();
    await waitFor(() => expect(result.current.notice).not.toEqual(lost));
    expect(result.current.notice).toEqual(expect.objectContaining({ kind: 'error' }));
    expect(result.current.notice).not.toEqual(willSend);
  });

  it("« I'm on board » withdraws a waiting « Driver didn't come »", async () => {
    const { result } = await setup();
    mockRespond = () => offline;
    await act(() => {
      result.current.driverNoShow();
    });
    await waitFor(() => expect(result.current.notice).toEqual(willSend));
    mockRespond = () => boarded;
    await act(() => {
      result.current.boarded();
    });
    await backOnline();
    expect(calls('report_driver_no_show')).toHaveLength(1);
  });

  it("« I've arrived » withdraws a waiting « Driver didn't come »: the driver came after all (03 BK-6, BK-8)", async () => {
    const { result } = await setup();
    mockRespond = () => offline;
    await act(() => {
      result.current.driverNoShow();
    });
    await waitFor(() => expect(result.current.notice).toEqual(willSend));
    mockRespond = () => ok(completed);
    await act(() => {
      result.current.arrived();
    });
    await backOnline();
    await waitFor(() => expect(calls('confirm_arrival').length).toBeGreaterThan(0));
    // the one try that got no answer was the whole of it: nothing is sent for it again
    expect(calls('report_driver_no_show')).toHaveLength(1);
  });

  it('keeps a quick reply that got no answer and sends it when the network is back, without reading the trip', async () => {
    const { onChanged, result } = await setup();
    await waitFor(() => expect(result.current.conversationId).toBe(CONVERSATION));
    mockRespond = () => offline;
    await act(() => {
      result.current.quickReply('on_my_way');
    });
    await waitFor(() => expect(result.current.notice).toEqual(willSend));
    mockRespond = () => ok({ message_id: 1, created_at: '2026-12-18T07:00:00+02:00' });
    await backOnline();
    await waitFor(() => expect(calls('send_message')).toHaveLength(2));
    expect(calls('send_message')[1]?.args).toEqual(calls('send_message')[0]?.args);
    await waitFor(() => expect(result.current.notice).toBeNull());
    expect(onChanged).not.toHaveBeenCalled();
  });
});

// 05 §4.4: invalid_state on an arrival tap means the mark is already there; any refused tap of a changed trip reads
// the trip again, but only the arrival taps may say « already recorded » (a seat cancelled meanwhile refuses the rest).
describe('a tap refused as invalid_state (DS-07)', () => {
  const refuse = (state: string) => () => ({
    data: null,
    error: { code: 'PT409', message: 'invalid_state', details: JSON.stringify({ state }) },
    status: 409,
  });
  it("I've arrived says it was already recorded and reads the trip again", async () => {
    mockRespond = refuse('completed');
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.arrived();
    });
    await waitFor(() =>
      expect(result.current.notice).toEqual({
        kind: 'error',
        key: 'tripday.alreadyRecorded',
        params: {},
      }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });
  it("I'm on board reads the trip again without saying it was recorded", async () => {
    mockRespond = refuse('cancelled');
    const { onChanged, result } = await setup();
    await act(() => {
      result.current.boarded();
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(result.current.notice).toEqual(expect.objectContaining({ kind: 'error' }));
    expect(result.current.notice).not.toEqual(
      expect.objectContaining({ key: 'tripday.alreadyRecorded' }),
    );
  });
  it('a quick reply the chat refuses is not « already recorded » and reads no trip', async () => {
    const { onChanged, result } = await setup();
    mockRespond = refuse('read_only');
    await act(() => {
      result.current.quickReply('on_my_way');
    });
    await waitFor(() =>
      expect(result.current.notice).toEqual(expect.objectContaining({ kind: 'error' })),
    );
    expect(result.current.notice).not.toEqual(
      expect.objectContaining({ key: 'tripday.alreadyRecorded' }),
    );
    expect(onChanged).not.toHaveBeenCalled();
  });
});
