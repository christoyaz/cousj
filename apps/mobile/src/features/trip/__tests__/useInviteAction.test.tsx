// The driver's Invite on M28 (05 M28 Writes, S0-104, S0-109; 03 §4.5; B32 part P4): the invite quote, then
// create_invite on it with one key per tap; "Invite anyway?" only for a quote that breaks the promise; one new
// quote after a stale one. quoteInvite and createInvite are tested in @cousj/api-client and replaced here.
import type { InviteQuote, PassengerPin, RpcResult } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import { useInviteAction } from '../useInviteAction';

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const PIN_A = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const PIN_B = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const REQUEST = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';

let mockKeys = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `0000000${String(mockKeys)}-0000-4000-8000-000000000000`;
  },
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => 'client' }));

type Created = { requestId: string; expiresAt: string; priceSeenMinor: null };
const mockQuote = jest.fn<Promise<RpcResult<InviteQuote>>, [unknown, unknown, AbortSignal]>();
const mockCreate = jest.fn<
  Promise<RpcResult<Created>>,
  [unknown, Record<string, unknown>, AbortSignal]
>();
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  quoteInvite: (client: unknown, input: unknown, signal: AbortSignal) =>
    mockQuote(client, input, signal),
  createInvite: (client: unknown, input: Record<string, unknown>, signal: AbortSignal) =>
    mockCreate(client, input, signal),
}));

const pin = (id: string): PassengerPin => ({
  id,
  passenger: { firstName: 'Maya', lastName: 'Khoury', verified: true },
  area: { centre: { lat: 33.9, lng: 35.5 }, radiusM: 500, locality: 'Jal el Dib' },
  timeKind: 'arrive_by',
  neededAt: '2026-12-21T05:45:00+00:00',
  note: null,
  estDetourS: 240,
  timeDeltaS: 0,
  invited: false,
});
const at = '2026-12-21T05:58:00+00:00';
const quoted = (quoteId: string, late = false): RpcResult<InviteQuote> => ({
  data: {
    quoteId,
    expiresAt: at,
    routeVersion: 3,
    detourS: 300,
    pickupWindow: null,
    arrivalAt: at,
    latestArrivalAt: at,
    breaksPromise: late,
    lateByS: late ? 180 : null,
    estimated: false,
  },
  error: null,
});
const created: RpcResult<Created> = {
  data: { requestId: REQUEST, expiresAt: at, priceSeenMinor: null },
  error: null,
};
const refusal = <T,>(code: string): RpcResult<T> =>
  ({ data: null, error: { code, params: {} } }) as RpcResult<T>;
const Q1 = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const Q2 = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';

const markInvited = jest.fn();
const dropPin = jest.fn();
const setup = () => renderHook(() => useInviteAction(TRIP, { markInvited, dropPin }));
const tap = async (
  result: { current: ReturnType<typeof useInviteAction> },
  id = PIN_A,
): Promise<void> => {
  await act(async () => {
    result.current.invite(pin(id));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

beforeEach(() => {
  mockKeys = 0;
  mockQuote.mockReset();
  mockCreate.mockReset();
  markInvited.mockReset();
  dropPin.mockReset();
});

describe('useInviteAction', () => {
  it('quotes the pin, sends the invite on that quote with no late risk, and marks the row invited', async () => {
    mockQuote.mockResolvedValue(quoted(Q1));
    mockCreate.mockResolvedValue(created);
    const { result } = await setup();
    await tap(result);
    expect(mockQuote).toHaveBeenCalledWith(
      'client',
      { tripId: TRIP, passengerRequestId: PIN_A },
      expect.any(AbortSignal),
    );
    expect(mockCreate).toHaveBeenCalledWith(
      'client',
      {
        tripId: TRIP,
        passengerRequestId: PIN_A,
        routeQuoteId: Q1,
        ackLateRisk: false,
        clientRequestId: expect.any(String) as string,
      },
      expect.any(AbortSignal),
    );
    expect(markInvited).toHaveBeenCalledWith(PIN_A);
    expect(result.current.sent).toEqual({ pinId: PIN_A, name: 'Maya Khoury' });
    expect(result.current.failure).toBeNull();
    expect(result.current.busy).toBe(false);
    await tap(result, PIN_B); // a new key for each tap
    const keys = mockCreate.mock.calls.map((call) => call[1]['clientRequestId']);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('asks "Invite anyway?" when the stop breaks the promise, and sends only after the yes, with the late risk', async () => {
    mockQuote.mockResolvedValue(quoted(Q1, true));
    mockCreate.mockResolvedValue(created);
    const { result } = await setup();
    await tap(result);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(result.current.late).toMatchObject({ pin: { id: PIN_A }, quote: { quoteId: Q1 } });
    await act(async () => {
      result.current.confirmLate();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(mockCreate).toHaveBeenCalledWith(
      'client',
      expect.objectContaining({ routeQuoteId: Q1, ackLateRisk: true }),
      expect.any(AbortSignal),
    );
    expect(result.current.late).toBeNull();
    expect(markInvited).toHaveBeenCalledWith(PIN_A);
  });

  it.each([
    ['route_changed', false, false],
    ['quote_expired', false, false],
    ['route_changed', true, false],
    ['quote_expired', true, true],
  ])(
    'a stale %s (after a yes: %s) asks one new quote; it is late again: %s, and the old yes never goes on it',
    async (code, afterYes, againLate) => {
      mockQuote
        .mockResolvedValueOnce(quoted(Q1, afterYes))
        .mockResolvedValueOnce(quoted(Q2, againLate));
      mockCreate.mockResolvedValueOnce(refusal(code)).mockResolvedValueOnce(created);
      const { result } = await setup();
      await tap(result);
      if (afterYes) {
        await act(async () => {
          result.current.confirmLate();
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
      }
      const onQ2 = mockCreate.mock.calls.filter((call) => call[1]['routeQuoteId'] === Q2);
      if (againLate) {
        expect(result.current.late).toMatchObject({ quote: { quoteId: Q2 } });
        expect(onQ2).toHaveLength(0);
      } else {
        expect(onQ2).toHaveLength(1);
        expect(onQ2[0]?.[1]['ackLateRisk']).toBe(false);
        expect(markInvited).toHaveBeenCalledWith(PIN_A);
      }
    },
  );

  it('shows the refusal when the second quote is stale too, and asks no third time', async () => {
    mockQuote.mockResolvedValue(quoted(Q1));
    mockCreate.mockResolvedValue(refusal('route_changed'));
    const { result } = await setup();
    await tap(result);
    expect(mockQuote).toHaveBeenCalledTimes(2);
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(result.current.failure).toEqual({
      kind: 'error',
      error: { code: 'route_changed', params: {} },
    });
    expect(markInvited).not.toHaveBeenCalled();
  });

  it('counts duplicate_request as invited, with no refusal and no "sent" notice', async () => {
    mockQuote.mockResolvedValue(quoted(Q1));
    mockCreate.mockResolvedValue(refusal('duplicate_request'));
    const { result } = await setup();
    await tap(result);
    expect(markInvited).toHaveBeenCalledWith(PIN_A);
    expect(result.current.failure).toBeNull();
    expect(result.current.sent).toBeNull();
  });

  it.each([
    ['the quote', true],
    ['the invite', false],
  ])('drops the row when %s says not_found', async (_which, atQuote) => {
    mockQuote.mockResolvedValue(atQuote ? refusal('not_found') : quoted(Q1));
    mockCreate.mockResolvedValue(refusal('not_found'));
    const { result } = await setup();
    await tap(result);
    expect(dropPin).toHaveBeenCalledWith(PIN_A);
    expect(result.current.failure).toEqual({ kind: 'gone' });
    expect(markInvited).not.toHaveBeenCalled();
  });

  it('leaves the rows alone when it is the trip that is gone (create_invite says field trip_id)', async () => {
    mockQuote.mockResolvedValue(quoted(Q1));
    mockCreate.mockResolvedValue({
      data: null,
      error: { code: 'not_found', params: { field: 'trip_id' } },
    } as unknown as RpcResult<Created>);
    const { result } = await setup();
    await tap(result);
    expect(result.current.failure).toEqual({ kind: 'tripGone' });
    expect(dropPin).not.toHaveBeenCalled();
  });

  it.each(['trip_full', 'rate_limited'])('shows %s as it is and marks nothing', async (code) => {
    mockQuote.mockResolvedValue(quoted(Q1));
    mockCreate.mockResolvedValue(refusal(code));
    const { result } = await setup();
    await tap(result);
    expect(result.current.failure).toEqual({ kind: 'error', error: { code, params: {} } });
    expect(markInvited).not.toHaveBeenCalled();
    expect(dropPin).not.toHaveBeenCalled();
  });

  it('sends nothing for a second tap while one is on its way, and is busy meanwhile', async () => {
    let answer: (r: RpcResult<InviteQuote>) => void = () => undefined;
    mockQuote.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    mockCreate.mockResolvedValue(created);
    const { result } = await setup();
    await act(() => {
      result.current.invite(pin(PIN_A));
      return Promise.resolve();
    });
    expect(result.current.busy).toBe(true);
    await act(() => {
      result.current.invite(pin(PIN_B));
      return Promise.resolve();
    });
    expect(mockQuote).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer(quoted(Q1));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current.busy).toBe(false);
  });

  it('clears the refusal at the next tap, and the "sent" notice when asked', async () => {
    mockQuote.mockResolvedValue(quoted(Q1));
    mockCreate.mockResolvedValueOnce(refusal('trip_full')).mockResolvedValueOnce(created);
    const { result } = await setup();
    await tap(result);
    expect(result.current.failure).not.toBeNull();
    await tap(result, PIN_B);
    expect(result.current.failure).toBeNull();
    await act(() => {
      result.current.clearSent();
      return Promise.resolve();
    });
    expect(result.current.sent).toBeNull();
  });
});
