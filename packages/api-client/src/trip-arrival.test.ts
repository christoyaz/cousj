// B38's arrival calls (03 §4.7; 05 M36, M40; 09 §2.6): reportArrival and confirmArrival. Each is one call under the
// caller's abort signal; its answer is parsed with @cousj/schemas, and an answer for another trip, booking or seat
// than the one sent is a malformed answer. A tap sends no evidence unless the caller gives some; the geofence's report
// (B38c part 2a) is source `geofence`, trip-level, with the whitelist's evidence key by key and nothing else.
import { describe, expect, it } from 'vitest';
import {
  confirmArrival,
  reportArrival,
  reportGeofenceArrival,
  type TripArrivalClient,
} from '../index.ts';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const TRIP = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const OTHER = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const EVENT = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';
const TS = '2026-12-18T05:58:00.000Z';
const MALFORMED = { code: 'unknown', params: {}, hint: null };

function rpcClient(answer: Answer) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: TripArrivalClient = {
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

const report = (extra: Record<string, unknown> = {}) => ({
  completed_booking_ids: [BOOKING],
  disputed_booking_ids: [],
  trip_status: 'arrived',
  late_status: null,
  ...extra,
});

describe('reportArrival', () => {
  it('sends the trip-level « Arrived » as a driver tap with no list, no evidence and the key', async () => {
    const { client, sent } = rpcClient(ok(report()));
    const signal = new AbortController().signal;
    const result = await reportArrival(
      client,
      { tripId: TRIP, bookingIds: null, clientEventId: EVENT, clientTs: TS },
      signal,
    );
    expect(sent).toEqual([
      {
        name: 'report_arrival',
        args: {
          p_trip_id: TRIP,
          p_booking_ids: null,
          p_source: 'driver_tap',
          p_client_event_id: EVENT,
          p_client_ts: TS,
        },
        signal,
      },
    ]);
    expect(result).toEqual({
      data: {
        completedBookingIds: [BOOKING],
        disputedBookingIds: [],
        tripStatus: 'arrived',
        lateStatus: null,
      },
      error: null,
    });
  });

  it('sends « Dropped off » with its seats, and the early confirmation only when given', async () => {
    const { client, sent } = rpcClient(ok(report()));
    await reportArrival(
      client,
      {
        tripId: TRIP,
        bookingIds: [BOOKING],
        clientEventId: EVENT,
        clientTs: TS,
        confirmEarly: true,
      },
      new AbortController().signal,
    );
    expect(sent[0]?.args).toMatchObject({ p_booking_ids: [BOOKING], p_confirm_early: true });
    const second = rpcClient(ok(report()));
    await reportArrival(
      second.client,
      { tripId: TRIP, bookingIds: [BOOKING], clientEventId: EVENT, clientTs: TS },
      new AbortController().signal,
    );
    expect(second.sent[0]?.args).not.toHaveProperty('p_confirm_early');
  });

  it('refuses seats the call never named', async () => {
    const { client } = rpcClient(ok(report({ completed_booking_ids: [OTHER] })));
    const result = await reportArrival(
      client,
      { tripId: TRIP, bookingIds: [BOOKING], clientEventId: EVENT, clientTs: TS },
      new AbortController().signal,
    );
    expect(result).toEqual({ data: null, error: MALFORMED });
  });

  it('keeps confirm_early_required, too_early and invalid_state with their detail', async () => {
    const early = await reportArrival(
      rpcClient(refused('confirm_early_required', 409, { field: 'arrival' })).client,
      { tripId: TRIP, bookingIds: null, clientEventId: EVENT, clientTs: TS },
      new AbortController().signal,
    );
    expect(early.error).toMatchObject({ code: 'confirm_early_required' });
    const opens = await reportArrival(
      rpcClient(refused('too_early', 409, { opens_at: '2026-12-18T05:20:00+00:00' })).client,
      { tripId: TRIP, bookingIds: null, clientEventId: EVENT, clientTs: TS },
      new AbortController().signal,
    );
    expect(opens.error).toMatchObject({
      code: 'too_early',
      params: { opens_at: '2026-12-18T05:20:00+00:00' },
    });
    const state = await reportArrival(
      rpcClient(refused('invalid_state', 409, { field: 'trip', state: 'scheduled' })).client,
      { tripId: TRIP, bookingIds: null, clientEventId: EVENT, clientTs: TS },
      new AbortController().signal,
    );
    expect(state.error).toMatchObject({ code: 'invalid_state', params: { state: 'scheduled' } });
  });
});

describe('reportGeofenceArrival', () => {
  it('sends source geofence, no list, the key, the time and the evidence by its whitelisted names', async () => {
    const { client, sent } = rpcClient(ok(report({ late_status: 'on_time' })));
    const signal = new AbortController().signal;
    const result = await reportGeofenceArrival(
      client,
      {
        tripId: TRIP,
        clientEventId: EVENT,
        clientTs: TS,
        evidence: { dwellS: 60, distBucket: 'le150', accBucket: 'le20', mockedSeen: false },
      },
      signal,
    );
    expect(sent).toEqual([
      {
        name: 'report_arrival',
        args: {
          p_trip_id: TRIP,
          p_booking_ids: null,
          p_source: 'geofence',
          p_client_event_id: EVENT,
          p_client_ts: TS,
          p_evidence: {
            dwell_s: 60,
            dist_bucket: 'le150',
            acc_bucket: 'le20',
            mocked_seen: false,
          },
        },
        signal,
      },
    ]);
    expect(result.data).toMatchObject({ tripStatus: 'arrived', lateStatus: 'on_time' });
  });

  it('never sends a property outside the evidence whitelist (no coordinate can ride along)', async () => {
    const { client, sent } = rpcClient(ok(report()));
    const evidence = { dwellS: 30, latitude: 33.9, lng: 35.5, coords: [1, 2] };
    await reportGeofenceArrival(
      client,
      { tripId: TRIP, clientEventId: EVENT, clientTs: TS, evidence },
      new AbortController().signal,
    );
    expect((sent[0]?.args as { p_evidence: unknown }).p_evidence).toEqual({ dwell_s: 30 });
  });

  it('keeps the server refusals as they are (an early geofence needs the driver instead)', async () => {
    const { client } = rpcClient(refused('confirm_early_required', 409, { field: 'arrival' }));
    const result = await reportGeofenceArrival(
      client,
      { tripId: TRIP, clientEventId: EVENT, clientTs: TS, evidence: { dwellS: 60 } },
      new AbortController().signal,
    );
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({ code: 'confirm_early_required' });
  });
});

describe('reportArrival evidence', () => {
  it("sends a tap's evidence when the caller gives some, and none otherwise", async () => {
    const { client, sent } = rpcClient(ok(report()));
    const signal = new AbortController().signal;
    await reportArrival(
      client,
      {
        tripId: TRIP,
        bookingIds: null,
        clientEventId: EVENT,
        clientTs: TS,
        evidence: { distBucket: 'gt2000', teleportSeen: true },
      },
      signal,
    );
    expect((sent[0]?.args as Record<string, unknown>)['p_evidence']).toEqual({
      dist_bucket: 'gt2000',
      teleport_seen: true,
    });
    expect((sent[0]?.args as Record<string, unknown>)['p_source']).toBe('driver_tap');
  });
});

describe('confirmArrival', () => {
  const answer = {
    booking_id: BOOKING,
    status: 'completed',
    trip_status: 'arrived',
    release_at: null,
  };

  it("sends the booking, the key and the device's time", async () => {
    const { client, sent } = rpcClient(ok(answer));
    const signal = new AbortController().signal;
    const result = await confirmArrival(
      client,
      { bookingId: BOOKING, clientEventId: EVENT, clientTs: TS },
      signal,
    );
    expect(sent).toEqual([
      {
        name: 'confirm_arrival',
        args: { p_booking_id: BOOKING, p_client_event_id: EVENT, p_client_ts: TS },
        signal,
      },
    ]);
    expect(result).toEqual({
      data: { bookingId: BOOKING, status: 'completed', tripStatus: 'arrived', releaseAt: null },
      error: null,
    });
  });

  it('sends no time when the caller has none', async () => {
    const { client, sent } = rpcClient(ok(answer));
    await confirmArrival(
      client,
      { bookingId: BOOKING, clientEventId: EVENT },
      new AbortController().signal,
    );
    expect(sent[0]?.args).toEqual({ p_booking_id: BOOKING, p_client_event_id: EVENT });
  });

  it('refuses the answer for another booking', async () => {
    const { client } = rpcClient(ok({ ...answer, booking_id: OTHER }));
    const result = await confirmArrival(
      client,
      { bookingId: BOOKING, clientEventId: EVENT },
      new AbortController().signal,
    );
    expect(result).toEqual({ data: null, error: MALFORMED });
  });

  it("keeps the server's refusal", async () => {
    const result = await confirmArrival(
      rpcClient(refused('too_early', 409, { opens_at: '2026-12-18T05:20:00+00:00' })).client,
      { bookingId: BOOKING, clientEventId: EVENT },
      new AbortController().signal,
    );
    expect(result.error).toMatchObject({ code: 'too_early' });
  });
});
