// B37 part 4's typed calls (03 §3.6 SB-4, §4.6; 05 M34): each sends only what the member chose, under the caller's signal,
// and refuses an answer about another seat or booking than the one sent.
import { describe, expect, it } from 'vitest';
import {
  cancelWeeklyBooking,
  endSeriesBooking,
  getSeriesBooking,
  getWeeklyCancelTerms,
  type SeriesBookingsClient,
} from '../index.ts';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

const SEAT = '3b7a1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const OTHER = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const SERIES = '5c8b2d3e-6f70-4b8c-9d8e-0f1a2b3c4d5e';
const CAMPUS = '0b9c8d7e-6f5a-4b3c-8d2e-1f0a9b8c7d6e';
const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const REQUEST_ID = '4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a';

function rpcClient(answer: Answer) {
  const sent: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        sent.push({ name, args, signal });
        return answer();
      },
    }),
  } as unknown as SeriesBookingsClient;
  return { client, sent };
}
const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const signal = () => new AbortController().signal;

const seat = (id: string) => ({
  id,
  status: 'active',
  weekday: 1,
  as: 'passenger',
  pickup_label: 'Zouk Mosbeh',
  pickup_offset_s: 300,
  ended_at: null,
  ended_reason: null,
  series: {
    id: SERIES,
    direction: 'to_campus',
    campus: { id: CAMPUS, code: 'CST', name: 'CST' },
    local_departure_time: '07:30',
    tz: 'Asia/Beirut',
    status: 'active',
    paused_until: null,
    ends_on: null,
  },
  member: null,
  upcoming: [],
});

describe('getSeriesBooking', () => {
  it('sends the id and parses the seat', async () => {
    const { client, sent } = rpcClient(ok(seat(SEAT)));
    const s = signal();
    const result = await getSeriesBooking(client, SEAT, s);
    expect(sent).toEqual([
      { name: 'get_series_booking', args: { p_series_booking_id: SEAT }, signal: s },
    ]);
    expect(result.error).toBeNull();
    expect(result.data?.id).toBe(SEAT);
  });
  it('refuses another seat than the one asked for, and a malformed answer', async () => {
    expect(
      (await getSeriesBooking(rpcClient(ok(seat(OTHER))).client, SEAT, signal())).error?.code,
    ).toBe('unknown');
    expect(
      (await getSeriesBooking(rpcClient(ok({ id: SEAT })).client, SEAT, signal())).error?.code,
    ).toBe('unknown');
  });
  it("hands back the server's error", async () => {
    const answer: Answer = () =>
      Promise.resolve({
        data: null,
        error: { code: 'PT404', message: 'not_found', details: null, hint: null },
        status: 404,
      });
    const result = await getSeriesBooking(rpcClient(answer).client, SEAT, signal());
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('not_found');
  });
});

describe('endSeriesBooking', () => {
  const ended = (id: string) => ({
    series_booking_id: id,
    status: 'ended',
    ended_at: '2026-12-24T07:00:00+00:00',
    ended_reason: 'ended_by_passenger',
  });
  it('sends only the id', async () => {
    const { client, sent } = rpcClient(ok(ended(SEAT)));
    const result = await endSeriesBooking(client, SEAT, signal());
    expect(sent[0]).toMatchObject({
      name: 'end_series_booking',
      args: { p_series_booking_id: SEAT },
    });
    expect(result.data).toEqual({
      seriesBookingId: SEAT,
      endedAt: '2026-12-24T07:00:00+00:00',
      endedReason: 'ended_by_passenger',
    });
  });
  it('refuses an answer about another seat', async () => {
    const result = await endSeriesBooking(rpcClient(ok(ended(OTHER))).client, SEAT, signal());
    expect(result.error?.code).toBe('unknown');
  });
});

describe('the weekly cancel', () => {
  it('asks for the terms with the weekly scope', async () => {
    const terms = {
      free: true,
      reason: 'window',
      counts_as_late: false,
      fee_pct: null,
      fee_minor: null,
      reason_required: false,
      passengers_affected: null,
      weekly: { series_booking_id: SEAT, weekday: 1 },
    };
    const { client, sent } = rpcClient(ok(terms));
    const result = await getWeeklyCancelTerms(client, BOOKING, signal());
    expect(sent[0]).toMatchObject({
      name: 'get_cancel_terms',
      args: { p_booking_id: BOOKING, p_scope: 'weekly' },
    });
    expect(result.data?.weekly).toEqual({ seriesBookingId: SEAT, weekday: 1 });
  });
  it('cancels with the weekly scope, the acknowledgement and the key, and never a fee', async () => {
    const done = {
      booking_id: BOOKING,
      status: 'cancelled_by_passenger',
      late: false,
      weekly: true,
    };
    const { client, sent } = rpcClient(ok(done));
    const result = await cancelWeeklyBooking(
      client,
      { bookingId: BOOKING, ackLate: true, clientRequestId: REQUEST_ID },
      signal(),
    );
    expect(sent[0]).toMatchObject({
      name: 'cancel_booking',
      args: {
        p_booking_id: BOOKING,
        p_scope: 'weekly',
        p_ack_late: true,
        p_client_request_id: REQUEST_ID,
      },
    });
    expect(result.data).toEqual({ bookingId: BOOKING, late: false, weekly: true });
  });
  it('refuses a cancel that did not end the seat, or is about another booking', async () => {
    const done = { booking_id: BOOKING, status: 'cancelled_by_passenger', late: false };
    const input = { bookingId: BOOKING, ackLate: false, clientRequestId: REQUEST_ID };
    expect(
      (await cancelWeeklyBooking(rpcClient(ok(done)).client, input, signal())).error?.code,
    ).toBe('unknown');
    expect(
      (
        await cancelWeeklyBooking(
          rpcClient(ok({ ...done, weekly: true, booking_id: OTHER })).client,
          input,
          signal(),
        )
      ).error?.code,
    ).toBe('unknown');
  });
});
