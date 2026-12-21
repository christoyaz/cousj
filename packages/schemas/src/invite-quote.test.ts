import { describe, expect, it } from 'vitest';
import { parseInviteQuote } from './invite-quote.ts';

// trip-quote's answer in mode invite (B32 part 4; supabase/functions/trip-quote/invite.ts `view`).
const answer = {
  quote_id: '3f0c1c52-8a57-4d0e-9a52-0d5d3a1f7b11',
  expires_at: '2026-12-21T05:20:00.000Z',
  route_version: 2,
  detour_s: 120,
  pickup_window: { from: '2026-12-21T05:29:00.000Z', to: '2026-12-21T05:33:00.000Z' },
  arrival_at: '2026-12-21T05:58:00.000Z',
  latest_arrival_at: '2026-12-21T06:00:00+00:00',
  breaks_promise: false,
  late_by_s: 0,
  estimated: false,
};

const expected = {
  quoteId: answer.quote_id,
  expiresAt: answer.expires_at,
  routeVersion: 2,
  detourS: 120,
  pickupWindow: { from: answer.pickup_window.from, to: answer.pickup_window.to },
  arrivalAt: answer.arrival_at,
  latestArrivalAt: answer.latest_arrival_at,
  breaksPromise: false,
  lateByS: 0,
  estimated: false,
};

describe('parseInviteQuote', () => {
  it('reads the answer into camelCase; unknown keys stay behind', () => {
    expect(parseInviteQuote({ ...answer, route: 'x', stops: [], shifts: [] })).toStrictEqual(
      expected,
    );
  });

  it('reads a trip from a campus: no window, no promise', () => {
    const from = { ...answer, pickup_window: null, latest_arrival_at: null, late_by_s: null };
    expect(parseInviteQuote(from)).toStrictEqual({
      ...expected,
      pickupWindow: null,
      latestArrivalAt: null,
      lateByS: null,
    });
  });

  it('reads a broken promise only with a lateness', () => {
    expect(parseInviteQuote({ ...answer, breaks_promise: true, late_by_s: 60 })).toMatchObject({
      breaksPromise: true,
      lateByS: 60,
    });
    expect(parseInviteQuote({ ...answer, breaks_promise: true, late_by_s: 0 })).toBeNull();
    expect(parseInviteQuote({ ...answer, breaks_promise: true, late_by_s: null })).toBeNull();
    expect(parseInviteQuote({ ...answer, breaks_promise: false, late_by_s: 60 })).toBeNull();
  });

  it('refuses a window that is not four minutes, or backwards', () => {
    const w = (from: string, to: string) => ({ ...answer, pickup_window: { from, to } });
    expect(parseInviteQuote(w('2026-12-21T05:29:00.000Z', '2026-12-21T05:34:00.000Z'))).toBeNull();
    expect(parseInviteQuote(w('2026-12-21T05:33:00.000Z', '2026-12-21T05:29:00.000Z'))).toBeNull();
  });

  it.each([
    ['quote_id', 'nope'],
    ['expires_at', '2026-12-21 05:20'],
    ['route_version', -1],
    ['detour_s', -1],
    ['detour_s', 1.5],
    ['arrival_at', null],
    ['estimated', 'no'],
  ])('refuses a bad %s', (key, value) => {
    expect(parseInviteQuote({ ...answer, [key]: value })).toBeNull();
  });

  it.each([null, undefined, 'x', 3, []])('refuses a non-object answer: %s', (value) => {
    expect(parseInviteQuote(value)).toBeNull();
  });
});
