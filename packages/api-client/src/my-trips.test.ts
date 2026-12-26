// B36's typed calls (03 §4.2, §4.6; 05 M12, M30, M31, M32; 09 §2.6): each is one call under the caller's abort
// signal, sends only what the member chose (never a fee or a price), and refuses an answer about another booking
// or trip than the one sent.
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  acknowledgeTripChange,
  cancelBooking,
  cancelTrip,
  endTripSeries,
  getTripCarId,
  getTripSeries,
  updateTripSeries,
  getCancelTerms,
  getLastTripChange,
  getWeeklySeat,
  listMyTrips,
  removePassenger,
  updateTrip,
  type MyTripsClient,
} from '../index.ts';
import type { Database } from './database.types.ts';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const OTHER = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const CAMPUS = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const IDEMPOTENCY = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';

function rpcClient(answer: Answer) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        sent.push({ name, args, signal });
        return answer();
      },
    }),
  } as unknown as MyTripsClient;
  return { client, sent };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const signal = () => new AbortController().signal;

const row = {
  side: 'driving',
  trip_id: TRIP,
  booking_id: null,
  departs_at: '2026-12-16T05:20:00+00:00',
  latest_arrival_at: '2026-12-16T05:55:00+00:00',
  direction: 'to_campus',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  status: 'scheduled',
  trip_status: 'scheduled',
  passengers: 0,
  seats_left: 3,
  seats_total: 3,
  pending_requests: 0,
  weekly: false,
};
const range = {
  from: new Date('2026-12-15T00:00:00Z'),
  to: new Date('2026-12-22T00:00:00Z'),
  role: 'all' as const,
};

describe('listMyTrips', () => {
  it('sends the range and the role and reads the rows', async () => {
    const { client, sent } = rpcClient(ok([row]));
    const s = signal();
    const result = await listMyTrips(client, { ...range, role: 'driving' }, s);
    expect(sent).toEqual([
      {
        name: 'list_my_trips',
        args: {
          p_from: '2026-12-15T00:00:00.000Z',
          p_to: '2026-12-22T00:00:00.000Z',
          p_role: 'driving',
        },
        signal: s,
      },
    ]);
    expect(result.error).toBeNull();
    expect(result.data?.[0]).toMatchObject({ tripId: TRIP, side: 'driving' });
  });

  it('refuses a row outside the range or of the other side', async () => {
    const late = {
      ...row,
      departs_at: '2026-12-22T00:00:00+00:00',
      latest_arrival_at: '2026-12-22T00:30:00+00:00',
    };
    expect((await listMyTrips(rpcClient(ok([late])).client, range, signal())).error).toEqual({
      code: 'unknown',
      params: {},
      hint: null,
    });
    const r = await listMyTrips(
      rpcClient(ok([row])).client,
      { ...range, role: 'riding' },
      signal(),
    );
    expect(r.error?.code).toBe('unknown');
  });

  it('passes the server error on', async () => {
    const failed: Answer = () =>
      Promise.resolve({
        data: null,
        error: {
          code: '22023',
          message: 'invalid_input',
          details: '{"field":"range"}',
          hint: 'errors.invalid_input',
        },
        status: 400,
      });
    const result = await listMyTrips(rpcClient(failed).client, range, signal());
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('invalid_input');
  });
});

const terms = {
  free: true,
  reason: 'window',
  counts_as_late: false,
  fee_pct: null,
  fee_minor: null,
  reason_required: false,
  passengers_affected: null,
};

describe('getCancelTerms', () => {
  it('asks by booking or by trip, for one day', async () => {
    const { client, sent } = rpcClient(ok(terms));
    await getCancelTerms(client, { bookingId: BOOKING }, signal());
    await getCancelTerms(client, { tripId: TRIP }, signal());
    expect(sent.map((c) => c.args)).toEqual([
      { p_booking_id: BOOKING, p_scope: 'occurrence' },
      { p_trip_id: TRIP, p_scope: 'occurrence' },
    ]);
    expect((await getCancelTerms(client, { tripId: TRIP }, signal())).data).toMatchObject({
      free: true,
    });
  });
});

describe('getWeeklySeat', () => {
  const answer = {
    free: true,
    reason: 'window',
    counts_as_late: false,
    fee_minor: null,
    reason_required: false,
    passengers_affected: null,
    weekly: { series_booking_id: OTHER, weekday: 3 },
  };

  it('asks the weekly terms of the booking and reads the standing seat', async () => {
    const { client, sent } = rpcClient(ok(answer));
    const result = await getWeeklySeat(client, BOOKING, signal());
    expect(sent[0]).toMatchObject({
      name: 'get_cancel_terms',
      args: { p_booking_id: BOOKING, p_scope: 'weekly' },
    });
    expect(result.data).toEqual({ seat: { seriesBookingId: OTHER, weekday: 3 } });
  });

  it('refuses an answer with no standing seat in it', async () => {
    const { client } = rpcClient(ok({ ...answer, weekly: null }));
    const result = await getWeeklySeat(client, BOOKING, signal());
    expect(result.error?.code).toBe('unknown');
  });
});

describe('cancelBooking', () => {
  const done = {
    booking_id: BOOKING,
    status: 'cancelled_by_passenger',
    late: false,
    fee_minor: null,
  };

  it('sends the booking, the acknowledgement and the key, never a fee', async () => {
    const { client, sent } = rpcClient(ok(done));
    const result = await cancelBooking(
      client,
      { bookingId: BOOKING, ackLate: true, clientRequestId: IDEMPOTENCY },
      signal(),
    );
    expect(sent[0]?.args).toEqual({
      p_booking_id: BOOKING,
      p_scope: 'occurrence',
      p_ack_late: true,
      p_client_request_id: IDEMPOTENCY,
    });
    expect(result.data).toEqual({ bookingId: BOOKING, late: false });
  });

  it('sends the weekly scope when the weekly seat stops too', async () => {
    const { client, sent } = rpcClient(ok({ ...done, weekly: true }));
    const result = await cancelBooking(
      client,
      { bookingId: BOOKING, ackLate: false, clientRequestId: IDEMPOTENCY, weekly: true },
      signal(),
    );
    expect(sent[0]?.args).toMatchObject({ p_scope: 'weekly' });
    expect(result.data).toEqual({ bookingId: BOOKING, late: false });
  });

  it('refuses an answer about another booking', async () => {
    const { client } = rpcClient(ok({ ...done, booking_id: OTHER }));
    const result = await cancelBooking(
      client,
      { bookingId: BOOKING, ackLate: false, clientRequestId: IDEMPOTENCY },
      signal(),
    );
    expect(result.error?.code).toBe('unknown');
  });
});

describe('removePassenger', () => {
  const done = { booking_id: BOOKING, status: 'cancelled_by_driver', late: true };
  const input = {
    bookingId: BOOKING,
    reasonCode: null,
    reasonText: '',
    ackLate: false,
    clientRequestId: IDEMPOTENCY,
  } as const;

  it('sends the booking, the acknowledgement and the key, and the reason only when there is one', async () => {
    const { client, sent } = rpcClient(ok(done));
    await removePassenger(client, input, signal());
    await removePassenger(
      client,
      { ...input, reasonCode: 'car_problem', reasonText: 'Flat tyre', ackLate: true },
      signal(),
    );
    expect(sent[0]).toMatchObject({ name: 'remove_passenger' });
    expect(sent[0]?.args).toEqual({
      p_booking_id: BOOKING,
      p_scope: 'occurrence',
      p_ack_late: false,
      p_client_request_id: IDEMPOTENCY,
    });
    expect(sent[1]?.args).toEqual({
      p_booking_id: BOOKING,
      p_scope: 'occurrence',
      p_reason_code: 'car_problem',
      p_reason_text: 'Flat tyre',
      p_ack_late: true,
      p_client_request_id: IDEMPOTENCY,
    });
  });

  it('reads the answer and refuses one about another booking', async () => {
    const good = await removePassenger(rpcClient(ok(done)).client, input, signal());
    expect(good.data).toEqual({ bookingId: BOOKING, late: true });
    const other = await removePassenger(
      rpcClient(ok({ ...done, booking_id: OTHER })).client,
      input,
      signal(),
    );
    expect(other.error?.code).toBe('unknown');
  });

  it('passes the server error on', async () => {
    const refused: Answer = () =>
      Promise.resolve({
        data: null,
        error: {
          code: 'PT409',
          message: 'late_fee_not_acknowledged',
          details: '{}',
          hint: 'errors.late_fee_not_acknowledged',
        },
        status: 409,
      });
    const result = await removePassenger(rpcClient(refused).client, input, signal());
    expect(result.error?.code).toBe('late_fee_not_acknowledged');
  });
});

describe('cancelTrip', () => {
  const done = { cancelled_trip_ids: [TRIP], late: true, refunded_bookings: 1 };

  it('sends the reason only when there is one', async () => {
    const { client, sent } = rpcClient(ok(done));
    const base = { tripId: TRIP, ackLate: false, clientRequestId: IDEMPOTENCY };
    await cancelTrip(client, { ...base, reasonCode: null, reasonText: '' }, signal());
    await cancelTrip(
      client,
      { ...base, reasonCode: 'car_problem', reasonText: 'Flat tyre' },
      signal(),
    );
    expect(sent.map((c) => c.args)).toEqual([
      {
        p_trip_id: TRIP,
        p_scope: 'occurrence',
        p_ack_late: false,
        p_client_request_id: IDEMPOTENCY,
      },
      {
        p_trip_id: TRIP,
        p_scope: 'occurrence',
        p_reason_code: 'car_problem',
        p_reason_text: 'Flat tyre',
        p_ack_late: false,
        p_client_request_id: IDEMPOTENCY,
      },
    ]);
  });

  it('refuses an answer about another trip', async () => {
    const { client } = rpcClient(ok({ ...done, cancelled_trip_ids: [OTHER] }));
    const input = {
      tripId: TRIP,
      reasonCode: null,
      reasonText: '',
      ackLate: false,
      clientRequestId: IDEMPOTENCY,
    };
    expect((await cancelTrip(client, input, signal())).error?.code).toBe('unknown');
  });
});

describe('updateTrip', () => {
  const done = { trip_ids: [TRIP], edit_seq: 3, notified: 2 };
  const base = {
    tripId: TRIP,
    expectedEditSeq: 2,
    routeQuoteId: null,
    ackLateRisk: false,
    clientRequestId: IDEMPOTENCY,
  };

  it('sends the seats and the note with the edit_seq seen, and no quote', async () => {
    const { client, sent } = rpcClient(ok(done));
    const result = await updateTrip(
      client,
      { ...base, patch: { seatsTotal: 2, notes: null } },
      signal(),
    );
    expect(sent[0]?.args).toEqual({
      p_trip_id: TRIP,
      p_expected_edit_seq: 2,
      p_patch: { seats_total: 2, notes: null },
      p_scope: 'occurrence',
      p_ack_late_risk: false,
      p_client_request_id: IDEMPOTENCY,
    });
    expect(result.data).toEqual({ tripIds: [TRIP], editSeq: 3, notified: 2 });
  });

  it('sends the times and the pin with the quote', async () => {
    const { client, sent } = rpcClient(ok(done));
    const patch = {
      departureAt: new Date('2026-12-16T05:30:00Z'),
      latestArrivalAt: new Date('2026-12-16T06:05:00Z'),
      pin: { lat: 33.94123, lng: 35.59456, label: 'Dbayeh' },
    };
    await updateTrip(client, { ...base, patch, routeQuoteId: OTHER, ackLateRisk: true }, signal());
    expect(sent[0]?.args).toMatchObject({
      p_patch: {
        departure_at: '2026-12-16T05:30:00.000Z',
        latest_arrival_at: '2026-12-16T06:05:00.000Z',
        pin: { lat: 33.94123, lng: 35.59456, label: 'Dbayeh' },
      },
      p_route_quote_id: OTHER,
      p_ack_late_risk: true,
    });
  });

  it('refuses an answer about another trip or an older edit', async () => {
    const other = await updateTrip(
      rpcClient(ok({ ...done, trip_ids: [OTHER] })).client,
      { ...base, patch: { seatsTotal: 2 } },
      signal(),
    );
    expect(other.error?.code).toBe('unknown');
    const stale = await updateTrip(
      rpcClient(ok({ ...done, edit_seq: 2 })).client,
      { ...base, patch: { seatsTotal: 2 } },
      signal(),
    );
    expect(stale.error?.code).toBe('unknown');
  });
});

describe('the last change and its acknowledgement', () => {
  it('reads no change as { change: null }, and a malformed one as unknown', async () => {
    expect((await getLastTripChange(rpcClient(ok(null)).client, BOOKING, signal())).data).toEqual({
      change: null,
    });
    expect((await getLastTripChange(rpcClient(ok({})).client, BOOKING, signal())).error?.code).toBe(
      'unknown',
    );
  });

  it('keeps the seat up to the edit seen', async () => {
    const { client, sent } = rpcClient(ok({ booking_id: BOOKING, edit_seq_seen: 3 }));
    const result = await acknowledgeTripChange(
      client,
      { bookingId: BOOKING, editSeq: 3 },
      signal(),
    );
    expect(sent[0]?.args).toEqual({ p_booking_id: BOOKING, p_edit_seq: 3 });
    expect(result.data).toEqual({ bookingId: BOOKING, editSeqSeen: 3 });
    const behind = rpcClient(ok({ booking_id: BOOKING, edit_seq_seen: 2 }));
    expect(
      (await acknowledgeTripChange(behind.client, { bookingId: BOOKING, editSeq: 3 }, signal()))
        .error?.code,
    ).toBe('unknown');
  });
});

describe('endTripSeries', () => {
  const SERIES = '5e6f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8a9b';
  const done = {
    series_id: SERIES,
    status: 'ended',
    cancelled_trip_ids: [],
    late: false,
    refunded_bookings: 0,
  };
  const input = {
    seriesId: SERIES,
    reasonCode: null,
    reasonText: '',
    ackLate: false,
    clientRequestId: IDEMPOTENCY,
  };

  it('ends the series and cancels its trips, even when none were left', async () => {
    const { client, sent } = rpcClient(ok(done));
    const result = await endTripSeries(client, input, signal());
    expect(result.data).toEqual({
      seriesId: SERIES,
      tripIds: [],
      late: false,
      refundedBookings: 0,
    });
    expect(sent[0]).toMatchObject({
      name: 'end_trip_series',
      args: {
        p_series_id: SERIES,
        p_cancel_materialised: true,
        p_ack_late: false,
        p_client_request_id: IDEMPOTENCY,
      },
    });
  });

  it('refuses an answer about another series', async () => {
    const { client } = rpcClient(ok({ ...done, series_id: OTHER }));
    expect((await endTripSeries(client, input, signal())).error).not.toBeNull();
  });
});

describe('getTripSeries', () => {
  it("selects that trip's series, its days and status only, as a table read", async () => {
    const urls: string[] = [];
    const client = createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (request) => {
          urls.push(request instanceof Request ? request.url : request.toString());
          return Promise.resolve(
            new Response(JSON.stringify([{ series: null }]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        },
      },
    });
    const result = await getTripSeries(client, TRIP, signal());
    expect(result.data).toEqual({ series: null });
    const url = new URL(urls[0] ?? '');
    expect(url.pathname).toBe('/rest/v1/trips');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      select:
        'series:trip_series(id,weekdays,status,edit_seq,local_departure_time,local_latest_arrival_time,seats_total,notes,vehicle_id)',
      id: `eq.${TRIP}`,
      limit: '1',
    });
  });
});

describe('updateTripSeries', () => {
  const SERIES_ID = '8a2b4c6d-1e3f-4a5b-9c7d-0e1f2a3b4c5d';
  const input = {
    seriesId: SERIES_ID,
    expectedEditSeq: 7,
    patch: { departureTime: '07:40', latestArrivalTime: '08:20', seatsTotal: 2, notes: null },
    clientRequestId: '11111111-2222-4333-8444-555555555555',
  };
  const done = { series_id: SERIES_ID, edit_seq: 8, made_trip_ids: [] };

  it("sends only the fields given, under the server's names", async () => {
    const { client, sent } = rpcClient(ok(done));
    const result = await updateTripSeries(client, input, signal());
    expect(result.data).toEqual({ seriesId: SERIES_ID, editSeq: 8 });
    expect(sent[0]).toMatchObject({
      name: 'update_trip_series',
      args: {
        p_series_id: SERIES_ID,
        p_expected_edit_seq: 7,
        p_patch: {
          departure_time: '07:40',
          latest_arrival_time: '08:20',
          seats_total: 2,
          notes: null,
        },
        p_client_request_id: input.clientRequestId,
      },
    });
  });

  it('leaves out what did not change and refuses an answer about another series', async () => {
    const { client, sent } = rpcClient(ok({ ...done, series_id: TRIP }));
    const result = await updateTripSeries(client, { ...input, patch: { seatsTotal: 1 } }, signal());
    expect(result.error).not.toBeNull();
    expect((sent[0] as { args: { p_patch: unknown } }).args.p_patch).toEqual({ seats_total: 1 });
  });
});

describe('the car of an edit (B57, X1)', () => {
  const CAR = 'c5700000-0000-4000-8000-000000000001';

  it('sends a chosen car as vehicle_id, on a trip and on the weeks to come', async () => {
    const trip = rpcClient(ok({ trip_ids: [TRIP], edit_seq: 5, notified: 0 }));
    await updateTrip(
      trip.client,
      {
        tripId: TRIP,
        expectedEditSeq: 4,
        patch: { vehicleId: CAR },
        routeQuoteId: null,
        ackLateRisk: false,
        clientRequestId: IDEMPOTENCY,
      },
      signal(),
    );
    expect(trip.sent[0]?.args).toMatchObject({ p_patch: { vehicle_id: CAR } });

    const series = rpcClient(ok({ series_id: TRIP, edit_seq: 8, made_trip_ids: [] }));
    await updateTripSeries(
      series.client,
      {
        seriesId: TRIP,
        expectedEditSeq: 7,
        patch: { vehicleId: CAR },
        clientRequestId: IDEMPOTENCY,
      },
      signal(),
    );
    expect(series.sent[0]?.args).toMatchObject({ p_patch: { vehicle_id: CAR } });
  });

  it.each([
    [[{ vehicle_id: CAR }], { vehicleId: CAR }],
    [[{ vehicle_id: null }], { vehicleId: null }],
  ])("reads the car id on one of the caller's trips", async (rows, data) => {
    const urls: string[] = [];
    const client = createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (request) => {
          urls.push(request instanceof Request ? request.url : request.toString());
          return Promise.resolve(
            new Response(JSON.stringify(rows), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        },
      },
    });
    const result = await getTripCarId(client, TRIP, signal());
    expect(result.data).toEqual(data);
    const url = new URL(urls[0] ?? '');
    expect(url.pathname).toBe('/rest/v1/trips');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      select: 'vehicle_id',
      id: `eq.${TRIP}`,
      limit: '1',
    });
  });
});
