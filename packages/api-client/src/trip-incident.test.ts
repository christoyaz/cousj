// B38's incident calls (03 §4.7, §3.12; 05 M41, M50; 09 §2.6): interruptTrip, openContest and withdrawContest. Each
// is one call under the caller's abort signal; its answer is parsed with @cousj/schemas, and an answer for another
// trip, booking or dispute than the one sent is a malformed answer.
import { describe, expect, it } from 'vitest';
import {
  createClient,
  getTripContests,
  interruptTrip,
  openContest,
  withdrawContest,
  type Database,
  type TripIncidentClient,
} from '../index.ts';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const OTHER = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const DISPUTE = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const EVENT = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';
const MALFORMED = { code: 'unknown', params: {}, hint: null };

function rpcClient(answer: Answer) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: TripIncidentClient = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        sent.push({ name, args, signal });
        return answer();
      },
    }),
  };
  return { client, sent };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const refused =
  (code: string, status: number, params: Record<string, unknown>): Answer =>
  () =>
    Promise.resolve({
      data: null,
      error: {
        code: `PT${String(status)}`,
        message: code,
        details: JSON.stringify(params),
        hint: null,
      },
      status,
    });

describe('interruptTrip', () => {
  const answer = {
    trip_id: TRIP,
    status: 'cancelled',
    cancelled_booking_ids: [],
    disputed_booking_ids: [BOOKING],
  };

  it('sends the reason, the note and the key', async () => {
    const { client, sent } = rpcClient(ok(answer));
    const signal = new AbortController().signal;
    const result = await interruptTrip(
      client,
      { tripId: TRIP, reason: 'breakdown', note: 'Flat tyre.', clientEventId: EVENT },
      signal,
    );
    expect(sent).toEqual([
      {
        name: 'interrupt_trip',
        args: {
          p_trip_id: TRIP,
          p_reason: 'breakdown',
          p_note: 'Flat tyre.',
          p_client_event_id: EVENT,
        },
        signal,
      },
    ]);
    expect(result).toEqual({
      data: {
        tripId: TRIP,
        status: 'cancelled',
        cancelledBookingIds: [],
        disputedBookingIds: [BOOKING],
      },
      error: null,
    });
  });

  it('sends no note when it is empty or only spaces (the server refuses an empty one)', async () => {
    for (const note of [undefined, '', '   ']) {
      const { client, sent } = rpcClient(ok(answer));
      await interruptTrip(
        client,
        { tripId: TRIP, reason: 'other', note, clientEventId: EVENT },
        new AbortController().signal,
      );
      expect(sent[0]?.args).toEqual({
        p_trip_id: TRIP,
        p_reason: 'other',
        p_note: null,
        p_client_event_id: EVENT,
      });
    }
  });

  it('refuses the answer for another trip', async () => {
    const { client } = rpcClient(ok({ ...answer, trip_id: OTHER }));
    const result = await interruptTrip(
      client,
      { tripId: TRIP, reason: 'accident', clientEventId: EVENT },
      new AbortController().signal,
    );
    expect(result).toEqual({ data: null, error: MALFORMED });
  });

  it('keeps invalid_state with the trip state', async () => {
    const result = await interruptTrip(
      rpcClient(refused('invalid_state', 409, { field: 'trip', state: 'arrived' })).client,
      { tripId: TRIP, reason: 'emergency', clientEventId: EVENT },
      new AbortController().signal,
    );
    expect(result.error).toMatchObject({ code: 'invalid_state', params: { state: 'arrived' } });
  });
});

describe('openContest', () => {
  const answer = { dispute_id: DISPUTE, booking_id: BOOKING, status: 'disputed' };

  it('sends the booking, subject, reason, note and the key', async () => {
    const { client, sent } = rpcClient(ok(answer));
    const signal = new AbortController().signal;
    const result = await openContest(
      client,
      {
        bookingId: BOOKING,
        subject: 'passenger_no_show',
        reasonCode: 'i_was_there',
        note: 'I waited at the pharmacy.',
        clientRequestId: EVENT,
      },
      signal,
    );
    expect(sent).toEqual([
      {
        name: 'open_contest',
        args: {
          p_booking_id: BOOKING,
          p_subject: 'passenger_no_show',
          p_reason_code: 'i_was_there',
          p_note: 'I waited at the pharmacy.',
          p_client_request_id: EVENT,
        },
        signal,
      },
    ]);
    expect(result).toEqual({
      data: { disputeId: DISPUTE, bookingId: BOOKING, status: 'disputed' },
      error: null,
    });
  });

  it('sends no note when there is none', async () => {
    const { client, sent } = rpcClient(ok(answer));
    await openContest(
      client,
      {
        bookingId: BOOKING,
        subject: 'driver_no_show',
        reasonCode: 'other_side_absent',
        clientRequestId: EVENT,
      },
      new AbortController().signal,
    );
    expect(sent[0]?.args).toMatchObject({ p_note: null });
  });

  it('refuses the answer for another booking', async () => {
    const { client } = rpcClient(ok({ ...answer, booking_id: OTHER }));
    const result = await openContest(
      client,
      {
        bookingId: BOOKING,
        subject: 'driver_no_show',
        reasonCode: 'other',
        clientRequestId: EVENT,
      },
      new AbortController().signal,
    );
    expect(result).toEqual({ data: null, error: MALFORMED });
  });

  it('keeps too_late with the time the window closed', async () => {
    const result = await openContest(
      rpcClient(refused('too_late', 409, { closed_at: '2026-12-18T05:00:00+00:00' })).client,
      {
        bookingId: BOOKING,
        subject: 'passenger_no_show',
        reasonCode: 'i_was_there',
        clientRequestId: EVENT,
      },
      new AbortController().signal,
    );
    expect(result.error).toMatchObject({
      code: 'too_late',
      params: { closed_at: '2026-12-18T05:00:00+00:00' },
    });
  });
});

describe('withdrawContest', () => {
  const answer = { dispute_id: DISPUTE, status: 'withdrawn', booking_status: 'no_show' };

  it('sends the dispute and reads the booking state it went back to', async () => {
    const { client, sent } = rpcClient(ok(answer));
    const signal = new AbortController().signal;
    const result = await withdrawContest(client, DISPUTE, signal);
    expect(sent).toEqual([{ name: 'withdraw_contest', args: { p_dispute_id: DISPUTE }, signal }]);
    expect(result).toEqual({
      data: { disputeId: DISPUTE, status: 'withdrawn', bookingStatus: 'no_show' },
      error: null,
    });
  });

  it('refuses the answer for another dispute', async () => {
    const { client } = rpcClient(ok({ ...answer, dispute_id: OTHER }));
    const result = await withdrawContest(client, DISPUTE, new AbortController().signal);
    expect(result).toEqual({ data: null, error: MALFORMED });
  });

  it("keeps the server's refusal", async () => {
    const result = await withdrawContest(
      rpcClient(refused('forbidden', 403, { field: 'dispute_id' })).client,
      DISPUTE,
      new AbortController().signal,
    );
    expect(result.error).toMatchObject({ code: 'forbidden' });
  });
});

describe('getTripContests (the disputes table, as RLS lets the member read it)', () => {
  type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  const client = (fetch: Fetch) =>
    createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
  const serve =
    (body: unknown, urls: string[] = []): Fetch =>
    (request) => {
      urls.push(request instanceof Request ? request.url : request.toString());
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    };
  const row = {
    id: DISPUTE,
    trip_id: TRIP,
    booking_id: BOOKING,
    subject: 'passenger_no_show',
    opened_role: 'passenger',
    status: 'open',
  };

  it("selects the trip's open and withdrawn disputes, six columns only, and parses them", async () => {
    const urls: string[] = [];
    const result = await getTripContests(
      client(serve([row], urls)),
      TRIP,
      new AbortController().signal,
    );
    expect(result).toEqual({
      data: [
        {
          disputeId: DISPUTE,
          bookingId: BOOKING,
          subject: 'passenger_no_show',
          openedRole: 'passenger',
          status: 'open',
        },
      ],
      error: null,
    });
    const url = new URL(urls[0] ?? '');
    expect(url.pathname).toBe('/rest/v1/disputes');
    expect(url.searchParams.get('select')).toBe('id,trip_id,booking_id,subject,opened_role,status');
    expect(url.searchParams.get('trip_id')).toBe(`eq.${TRIP}`);
    expect(url.searchParams.get('status')).toBe('in.(open,withdrawn)');
  });

  it('a malformed row is a fault, never an empty list', async () => {
    const result = await getTripContests(
      client(serve([{ id: 'x' }])),
      TRIP,
      new AbortController().signal,
    );
    expect(result.error).not.toBeNull();
    expect(result.data).toBeNull();
  });

  it('a row of another trip is a fault', async () => {
    const result = await getTripContests(
      client(serve([{ ...row, trip_id: OTHER }])),
      TRIP,
      new AbortController().signal,
    );
    expect(result.error).not.toBeNull();
  });
});
