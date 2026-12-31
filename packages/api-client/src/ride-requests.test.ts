// B31's typed calls (03 §4.5; 05 M26, M27; 09 §2.6: every answer is parsed with @cousj/schemas before the app
// sees it): getTrip's requester page, createRideRequest and withdrawRideRequest. Each is one call under the
// caller's abort signal and settles as the first run's calls do. createRideRequest sends the pin, its label, the
// note when there is one and the client's idempotency key, and nothing the server computes or a later step adds:
// no price but the amount shown, when one was (X3), no scope (B37), no passenger pin (B32).
import { describe, expect, it } from 'vitest';
import {
  acceptRideRequest,
  createRideRequest,
  declineRideRequest,
  getRideRequest,
  getTrip,
  listRideRequests,
  withdrawRideRequest,
  type CreateRideRequestInput,
  type RideRequestClient,
  type RideRequestReadsClient,
  type TripClient,
} from '../index.ts';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const CAMPUS = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';
const DRIVER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const REQUEST = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const IDEMPOTENCY = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';

const requester = {
  relation: 'requester',
  id: TRIP,
  status: 'scheduled',
  is_full: false,
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-16T05:20:00+00:00',
  latest_arrival_at: '2026-12-16T05:55:00+00:00',
  seats_left: 2,
  edit_seq: 0,
  route_version: 1,
  notes: null,
  route: 'wyzmEssnyE_@?',
  driver: { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: false },
  ends: [
    { kind: 'origin', label: 'Jounieh, Kaslik', point: { lat: 33.98, lng: 35.62 } },
    { kind: 'destination', label: 'CST Mar Roukoz', point: { lat: 33.87, lng: 35.56 } },
  ],
  stops: [],
  my_request: {
    id: REQUEST,
    status: 'pending',
    pickup_label: 'Dbayeh, highway exit',
    pickup: { lat: 33.94, lng: 35.59 },
    note: null,
    expires_at: '2026-12-16T05:05:00+00:00',
  },
  est_pickup_eta_at: '2026-12-16T05:31:00+00:00',
};

const input: CreateRideRequestInput = {
  tripId: TRIP,
  pickup: { lat: 33.94123, lng: 35.59456, label: 'Dbayeh, highway exit' },
  note: 'I wait by the pharmacy.',
  clientRequestId: IDEMPOTENCY,
};

function rpcClient(answer: Answer) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: RideRequestClient & RideRequestReadsClient & TripClient = {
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

describe('getTrip, the requester page', () => {
  it("reads the requester's page as well as the driver's", async () => {
    const { client } = rpcClient(ok(requester));
    const result = await getTrip(client, TRIP, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(result.data?.relation).toBe('requester');
    if (result.data?.relation === 'requester') {
      expect(result.data.myRequest.id).toBe(REQUEST);
      expect(result.data.driver?.firstName).toBe('Maya');
    }
  });

  it('refuses the page of another trip than the one asked for', async () => {
    const other = { ...requester, id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e' };
    const { client } = rpcClient(ok(other));
    const result = await getTrip(client, TRIP, new AbortController().signal);
    expect(result).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });
});

describe('createRideRequest', () => {
  it("sends scope 'weekly' only when the weekly seat is asked for", async () => {
    const answer = ok({
      request_id: REQUEST,
      expires_at: '2026-12-16T05:05:00+00:00',
      price_seen_minor: null,
    });
    const { client, sent } = rpcClient(answer);
    const signal = new AbortController().signal;
    await createRideRequest(client, { ...input, weekly: true }, signal);
    await createRideRequest(client, { ...input, weekly: false }, signal);
    expect((sent[0] as { args: Record<string, unknown> }).args['p_scope']).toBe('weekly');
    expect((sent[1] as { args: Record<string, unknown> }).args).not.toHaveProperty('p_scope');
  });

  it('sends the amount the rider was shown, and none when none was', async () => {
    const answer = ok({
      request_id: REQUEST,
      expires_at: '2026-12-16T05:05:00+00:00',
      price_seen_minor: 165,
    });
    const { client, sent } = rpcClient(answer);
    const signal = new AbortController().signal;
    await createRideRequest(client, { ...input, expectedPriceMinor: 0 }, signal);
    await createRideRequest(client, input, signal);
    expect((sent[0] as { args: Record<string, unknown> }).args['p_expected_price_minor']).toBe(0);
    expect((sent[1] as { args: Record<string, unknown> }).args).not.toHaveProperty(
      'p_expected_price_minor',
    );
  });

  it('sends the pin, its label, the note and the key, and nothing else', async () => {
    const { client, sent } = rpcClient(
      ok({ request_id: REQUEST, expires_at: '2026-12-16T05:05:00+00:00', price_seen_minor: null }),
    );
    const signal = new AbortController().signal;
    const result = await createRideRequest(client, input, signal);
    expect(sent).toEqual([
      {
        name: 'create_ride_request',
        args: {
          p_trip_id: TRIP,
          p_pickup_lat: 33.94123,
          p_pickup_lng: 35.59456,
          p_pickup_label: 'Dbayeh, highway exit',
          p_note: 'I wait by the pharmacy.',
          p_client_request_id: IDEMPOTENCY,
        },
        signal,
      },
    ]);
    expect(result).toEqual({
      data: { requestId: REQUEST, expiresAt: '2026-12-16T05:05:00+00:00', priceSeenMinor: null },
      error: null,
    });
  });

  it('sends no note when there is none', async () => {
    const { client, sent } = rpcClient(
      ok({ request_id: REQUEST, expires_at: '2026-12-16T05:05:00+00:00', price_seen_minor: null }),
    );
    await createRideRequest(client, { ...input, note: '' }, new AbortController().signal);
    expect(sent[0]?.args).not.toHaveProperty('p_note');
  });

  it("keeps the server's refusal with its code and detail", async () => {
    const { client } = rpcClient(refused('duplicate_request', 409, { field: 'trip_id' }));
    const result = await createRideRequest(client, input, new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({ code: 'duplicate_request' });
  });

  it('reads a malformed answer as unknown, never as a request', async () => {
    const { client } = rpcClient(ok({ request_id: 'r-1', expires_at: 'soon' }));
    const result = await createRideRequest(client, input, new AbortController().signal);
    expect(result).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });
});

describe('withdrawRideRequest', () => {
  it('sends the request and the key, and reads a withdrawal or an expiry', async () => {
    for (const status of ['withdrawn', 'expired'] as const) {
      const { client, sent } = rpcClient(ok({ request_id: REQUEST, status }));
      const signal = new AbortController().signal;
      const result = await withdrawRideRequest(
        client,
        { requestId: REQUEST, clientRequestId: IDEMPOTENCY },
        signal,
      );
      expect(sent).toEqual([
        {
          name: 'withdraw_ride_request',
          args: { p_request_id: REQUEST, p_client_request_id: IDEMPOTENCY },
          signal,
        },
      ]);
      expect(result).toEqual({ data: { requestId: REQUEST, status }, error: null });
    }
  });

  it('refuses the answer for another request', async () => {
    const { client } = rpcClient(
      ok({ request_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', status: 'withdrawn' }),
    );
    const result = await withdrawRideRequest(
      client,
      { requestId: REQUEST, clientRequestId: IDEMPOTENCY },
      new AbortController().signal,
    );
    expect(result).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });

  it("keeps the server's refusal", async () => {
    const { client } = rpcClient(refused('invalid_state', 409, { field: 'status' }));
    const result = await withdrawRideRequest(
      client,
      { requestId: REQUEST, clientRequestId: IDEMPOTENCY },
      new AbortController().signal,
    );
    expect(result.error).toMatchObject({ code: 'invalid_state' });
  });
});

// B33 part 2's reads (05 M13, M29): the boxes of the Requests tab and one request. Each is one call under the
// caller's abort signal; the answer is parsed with @cousj/schemas, and a row that cannot belong to what was asked
// (another box's, another request) is refused as a malformed answer.
const PERSON = { id: DRIVER, first_name: 'Maya', last_name: 'Khoury', verified: true };
const TRIP_JSON = {
  id: TRIP,
  status: 'scheduled',
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  departure_at: '2026-12-18T05:20:00+00:00',
  latest_arrival_at: '2026-12-18T05:55:00+00:00',
  seats_left: 2,
  route_version: 1,
  edit_seq: 0,
};
const listRow = {
  id: REQUEST,
  kind: 'request',
  status: 'pending',
  role: 'driver',
  created_at: '2026-12-17T04:00:00+00:00',
  expires_at: '2026-12-17T04:15:00+00:00',
  decided_at: null,
  closed_reason: null,
  note: null,
  pickup_label: 'Dbayeh, highway exit',
  other_member: PERSON,
  trip: TRIP_JSON,
};
const detailJson = {
  ...listRow,
  role: undefined,
  pickup_label: undefined,
  scope: 'occurrence',
  pickup: { label: 'Dbayeh, highway exit', point: { lat: 33.94, lng: 35.59 } },
};
const SENT = { ...listRow, role: 'passenger' };
const HISTORY = {
  ...listRow,
  status: 'declined',
  decided_at: '2026-12-17T04:05:00+00:00',
  role: 'passenger',
};
const UNKNOWN = { data: null, error: { code: 'unknown', params: {}, hint: null } };

describe('listRideRequests', () => {
  it('sends the box and nothing else, and reads the rows', async () => {
    const { client, sent } = rpcClient(ok([listRow]));
    const signal = new AbortController().signal;
    const result = await listRideRequests(client, 'to_answer', signal);
    expect(sent).toEqual([{ name: 'list_ride_requests', args: { p_box: 'to_answer' }, signal }]);
    expect(result.error).toBeNull();
    expect(result.data?.map((r) => r.id)).toEqual([REQUEST]);
    expect(result.data?.[0]?.otherMember?.firstName).toBe('Maya');
  });

  it('reads an empty box', async () => {
    const { client } = rpcClient(ok([]));
    expect(await listRideRequests(client, 'sent', new AbortController().signal)).toEqual({
      data: [],
      error: null,
    });
  });

  it.each([
    ['to_answer', [SENT]],
    ['to_answer', [{ ...listRow, status: 'expired', decided_at: '2026-12-17T04:15:00+00:00' }]],
    ['to_answer', [{ ...listRow, kind: 'invite' }]],
    ['sent', [listRow]],
    ['sent', [{ ...SENT, kind: 'invite' }]],
    ['sent', [{ ...HISTORY, role: 'passenger' }]],
    ['history', [SENT]],
  ] as const)('refuses a row that is not of the %s box', async (box, rows) => {
    const { client } = rpcClient(ok(rows));
    expect(await listRideRequests(client, box, new AbortController().signal)).toEqual(UNKNOWN);
  });

  // 05 M13: an invite waits for its passenger and is sent by its driver, so the roles swap.
  it.each([
    ['to_answer', { ...listRow, kind: 'invite', role: 'passenger' }],
    ['sent', { ...listRow, kind: 'invite', role: 'driver' }],
  ] as const)('reads an invite in the %s box', async (box, row) => {
    const { client } = rpcClient(ok([row]));
    const result = await listRideRequests(client, box, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(result.data?.map((r) => r.kind)).toEqual(['invite']);
  });

  it('reads a sent request and a closed one in their own boxes', async () => {
    const sent = rpcClient(ok([SENT]));
    expect(
      (await listRideRequests(sent.client, 'sent', new AbortController().signal)).error,
    ).toBeNull();
    const history = rpcClient(ok([HISTORY]));
    expect(
      (await listRideRequests(history.client, 'history', new AbortController().signal)).error,
    ).toBeNull();
  });

  it("keeps the server's refusal with its code", async () => {
    const { client } = rpcClient(refused('account_inactive', 403, { field: 'account' }));
    const result = await listRideRequests(client, 'sent', new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({ code: 'account_inactive' });
  });

  it('reads an abort as a timeout, never as an empty box', async () => {
    const controller = new AbortController();
    const { client } = rpcClient(() => {
      controller.abort();
      return Promise.resolve({
        data: null,
        error: { message: 'AbortError', details: '', hint: '', code: '' },
        status: 0,
      });
    });
    const result = await listRideRequests(client, 'sent', controller.signal);
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({ code: 'timeout' });
  });

  it('reads a malformed answer as unknown', async () => {
    const { client } = rpcClient(ok({ rows: [] }));
    expect(await listRideRequests(client, 'sent', new AbortController().signal)).toEqual(UNKNOWN);
  });
});

describe('getRideRequest', () => {
  it('sends the request id and nothing else, and reads the request', async () => {
    const { client, sent } = rpcClient(ok(detailJson));
    const signal = new AbortController().signal;
    const result = await getRideRequest(client, REQUEST, signal);
    expect(sent).toEqual([{ name: 'get_ride_request', args: { p_request_id: REQUEST }, signal }]);
    expect(result.error).toBeNull();
    expect(result.data?.pickup.label).toBe('Dbayeh, highway exit');
    expect(result.data?.otherMember?.lastName).toBe('Khoury');
  });

  it('refuses the answer for another request, in any letter case', async () => {
    const other = { ...detailJson, id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e' };
    expect(
      await getRideRequest(rpcClient(ok(other)).client, REQUEST, new AbortController().signal),
    ).toEqual(UNKNOWN);
    const upper = { ...detailJson, id: REQUEST.toUpperCase() };
    expect(
      (await getRideRequest(rpcClient(ok(upper)).client, REQUEST, new AbortController().signal))
        .error,
    ).toBeNull();
  });

  it('keeps not_found, which hides a block as well as a stranger', async () => {
    const { client } = rpcClient(refused('not_found', 404, { field: 'request_id' }));
    const result = await getRideRequest(client, REQUEST, new AbortController().signal);
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({ code: 'not_found' });
  });

  it('reads a malformed answer as unknown', async () => {
    const { client } = rpcClient(ok({ id: REQUEST }));
    expect(await getRideRequest(client, REQUEST, new AbortController().signal)).toEqual(UNKNOWN);
  });
});

const QUOTE = '6b5c4d3e-2f1a-4b0c-9d8e-7f6a5b4c3d2e';
const BOOKING = '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d';

describe('acceptRideRequest', () => {
  it('sends the request, the quote, the late-risk answer and a key, and nothing else', async () => {
    const { client, sent } = rpcClient(
      ok({ outcome: 'accepted', booking_id: BOOKING, price_locked_minor: null }),
    );
    const signal = new AbortController().signal;
    const result = await acceptRideRequest(
      client,
      { requestId: REQUEST, routeQuoteId: QUOTE, ackLateRisk: true, clientRequestId: IDEMPOTENCY },
      signal,
    );
    expect(sent).toEqual([
      {
        name: 'accept_ride_request',
        args: {
          p_request_id: REQUEST,
          p_route_quote_id: QUOTE,
          p_ack_late_risk: true,
          p_client_request_id: IDEMPOTENCY,
        },
        signal,
      },
    ]);
    expect(result).toEqual({
      data: { outcome: 'accepted', bookingId: BOOKING, priceLockedMinor: null },
      error: null,
    });
  });

  it('sends the late-risk answer as given, true or false', async () => {
    for (const ackLateRisk of [true, false]) {
      const { client, sent } = rpcClient(ok({ outcome: 'expired' }));
      await acceptRideRequest(
        client,
        { requestId: REQUEST, routeQuoteId: QUOTE, ackLateRisk, clientRequestId: IDEMPOTENCY },
        new AbortController().signal,
      );
      expect(sent[0]?.args).toEqual({
        p_request_id: REQUEST,
        p_route_quote_id: QUOTE,
        p_ack_late_risk: ackLateRisk,
        p_client_request_id: IDEMPOTENCY,
      });
    }
  });

  it('lets an error win over an answer that would parse', async () => {
    const { client } = rpcClient(() =>
      Promise.resolve({
        data: { outcome: 'accepted', booking_id: BOOKING, price_locked_minor: null },
        error: {
          code: 'PT409',
          message: 'route_changed',
          details: '{}',
          hint: null,
        },
        status: 409,
      }),
    );
    const result = await acceptRideRequest(
      client,
      { requestId: REQUEST, routeQuoteId: QUOTE, ackLateRisk: false, clientRequestId: IDEMPOTENCY },
      new AbortController().signal,
    );
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({ code: 'route_changed' });
  });

  it('sends no price and no fuel figure, whatever the caller passes in', async () => {
    const { client, sent } = rpcClient(ok({ outcome: 'expired' }));
    const input = {
      requestId: REQUEST,
      routeQuoteId: QUOTE,
      ackLateRisk: false,
      clientRequestId: IDEMPOTENCY,
      price: 1,
      fuel: 2,
    };
    await acceptRideRequest(client, input, new AbortController().signal);
    expect(Object.keys(sent[0]?.args as object).sort()).toEqual([
      'p_ack_late_risk',
      'p_client_request_id',
      'p_request_id',
      'p_route_quote_id',
    ]);
  });

  it('reads an expired request, an unavailable passenger and a stale invite as outcomes, not errors', async () => {
    for (const outcome of ['expired', 'unavailable', 'invite_stale'] as const) {
      const { client } = rpcClient(ok({ outcome }));
      const result = await acceptRideRequest(
        client,
        {
          requestId: REQUEST,
          routeQuoteId: QUOTE,
          ackLateRisk: false,
          clientRequestId: IDEMPOTENCY,
        },
        new AbortController().signal,
      );
      expect(result).toEqual({ data: { outcome }, error: null });
    }
  });

  it('hands back route_changed, quote_expired and the other refusals as codes', async () => {
    const codes = [
      [409, 'route_changed'],
      [409, 'quote_expired'],
      [409, 'seat_unavailable'],
      [409, 'booking_conflict'],
      [409, 'late_risk_not_acknowledged'],
      [409, 'invalid_state'],
      [404, 'not_found'],
    ] as const;
    for (const [status, code] of codes) {
      const { client } = rpcClient(refused(code, status, {}));
      const result = await acceptRideRequest(
        client,
        {
          requestId: REQUEST,
          routeQuoteId: QUOTE,
          ackLateRisk: false,
          clientRequestId: IDEMPOTENCY,
        },
        new AbortController().signal,
      );
      expect(result.data).toBeNull();
      expect(result.error).toMatchObject({ code });
    }
  });

  it('turns a malformed answer into the unknown error', async () => {
    const { client } = rpcClient(ok({ outcome: 'accepted' }));
    const result = await acceptRideRequest(
      client,
      { requestId: REQUEST, routeQuoteId: QUOTE, ackLateRisk: false, clientRequestId: IDEMPOTENCY },
      new AbortController().signal,
    );
    expect(result).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });
});

describe('declineRideRequest', () => {
  it('sends the request and the key, and reads each status', async () => {
    for (const status of ['declined', 'expired', 'cancelled'] as const) {
      const { client, sent } = rpcClient(ok({ request_id: REQUEST, status }));
      const signal = new AbortController().signal;
      const result = await declineRideRequest(
        client,
        { requestId: REQUEST, clientRequestId: IDEMPOTENCY },
        signal,
      );
      expect(sent).toEqual([
        {
          name: 'decline_ride_request',
          args: { p_request_id: REQUEST, p_client_request_id: IDEMPOTENCY },
          signal,
        },
      ]);
      expect(result).toEqual({ data: { requestId: REQUEST, status }, error: null });
    }
  });

  it('refuses the answer for another request', async () => {
    const { client } = rpcClient(
      ok({ request_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', status: 'declined' }),
    );
    const result = await declineRideRequest(
      client,
      { requestId: REQUEST, clientRequestId: IDEMPOTENCY },
      new AbortController().signal,
    );
    expect(result).toEqual({ data: null, error: { code: 'unknown', params: {}, hint: null } });
  });

  it('compares the request id without regard to case, in both directions', async () => {
    const upper = REQUEST.toUpperCase();
    for (const [sentId, answered] of [
      [upper, REQUEST],
      [REQUEST, upper],
    ] as const) {
      const { client } = rpcClient(ok({ request_id: answered, status: 'declined' }));
      const result = await declineRideRequest(
        client,
        { requestId: sentId, clientRequestId: IDEMPOTENCY },
        new AbortController().signal,
      );
      expect(result.error).toBeNull();
      expect(result.data?.status).toBe('declined');
    }
  });

  it('lets an error win over an answer that would parse', async () => {
    const { client } = rpcClient(() =>
      Promise.resolve({
        data: { request_id: REQUEST, status: 'declined' },
        error: { code: 'PT409', message: 'invalid_state', details: '{}', hint: null },
        status: 409,
      }),
    );
    const result = await declineRideRequest(
      client,
      { requestId: REQUEST, clientRequestId: IDEMPOTENCY },
      new AbortController().signal,
    );
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({ code: 'invalid_state' });
  });

  it("keeps the server's refusal", async () => {
    const { client } = rpcClient(refused('invalid_state', 409, { state: 'accepted' }));
    const result = await declineRideRequest(
      client,
      { requestId: REQUEST, clientRequestId: IDEMPOTENCY },
      new AbortController().signal,
    );
    expect(result.error).toMatchObject({ code: 'invalid_state' });
  });
});
