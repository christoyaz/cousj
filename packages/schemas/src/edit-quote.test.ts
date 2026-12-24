import { describe, expect, it } from 'vitest';
import { parseEditQuote } from './edit-quote.ts';

interface Stop {
  seq: number;
  kind: string;
  stop_id: string;
  eta_at: string;
}
const at = (n: number): Stop => STOPS[n] as Stop;

// trip-quote's answer in mode edit (B36 part 3c; supabase/functions/trip-quote/edit.ts `view`).
const STOPS: Stop[] = [
  {
    seq: 0,
    kind: 'origin',
    stop_id: '7b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b44',
    eta_at: '2026-12-23T05:20:00.000Z',
  },
  {
    seq: 1,
    kind: 'pickup',
    stop_id: '6b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b33',
    eta_at: '2026-12-23T05:31:00.000Z',
  },
  {
    seq: 2,
    kind: 'destination',
    stop_id: '8b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b55',
    eta_at: '2026-12-23T05:58:00.000Z',
  },
];

const answer = {
  quote_id: '3f0c1c52-8a57-4d0e-9a52-0d5d3a1f7b11',
  expires_at: '2026-12-23T05:10:00.000Z',
  route_version: 3,
  departure_at: '2026-12-23T05:20:00.000Z',
  arrival_at: '2026-12-23T05:58:00.000Z',
  campus_eta_at: '2026-12-23T05:58:00.000Z',
  breaks_promise: true,
  late_by_s: 181,
  estimated: false,
  shifts: [{ stop_id: at(1).stop_id, shift_s: -600 }],
  route: '_p~iF~ps|U_ulLnnqC',
  stops: STOPS,
};

const expected = {
  quoteId: answer.quote_id,
  expiresAt: answer.expires_at,
  routeVersion: 3,
  departureAt: answer.departure_at,
  arrivalAt: answer.arrival_at,
  campusEtaAt: answer.campus_eta_at,
  breaksPromise: true,
  lateByS: 181,
  estimated: false,
  shifts: [{ stopId: at(1).stop_id, shiftS: -600 }],
  route: answer.route,
  stops: STOPS.map((s) => ({ seq: s.seq, kind: s.kind, stopId: s.stop_id, etaAt: s.eta_at })),
};

describe('parseEditQuote', () => {
  it('reads the answer in camelCase and drops unknown keys', () => {
    expect(parseEditQuote({ ...answer, extra: 1 })).toStrictEqual(expected);
  });

  it('a trip from a campus: no campus time, no promise', () => {
    const out = parseEditQuote({
      ...answer,
      campus_eta_at: null,
      breaks_promise: false,
      late_by_s: null,
    });
    expect(out).toMatchObject({ campusEtaAt: null, breaksPromise: false, lateByS: null });
  });

  it('a quote within the promise is not late', () => {
    expect(parseEditQuote({ ...answer, breaks_promise: false, late_by_s: 0 })).toMatchObject({
      breaksPromise: false,
      lateByS: 0,
    });
  });

  it.each([
    ['null', null],
    ['a string', 'x'],
    ['no quote id', { ...answer, quote_id: undefined }],
    ['a quote id that is not a uuid', { ...answer, quote_id: 'q1' }],
    ['an expiry without an offset', { ...answer, expires_at: '2026-12-23T05:10:00' }],
    ['a negative route version', { ...answer, route_version: -1 }],
    ['a promise broken with no lateness', { ...answer, late_by_s: 0 }],
    ['a promise broken without a campus time', { ...answer, campus_eta_at: null }],
    ['lateness without a broken promise', { ...answer, breaks_promise: false }],
    [
      'a departure that is not the first stop',
      { ...answer, departure_at: '2026-12-23T05:21:00.000Z' },
    ],
    ['an arrival that is not the last stop', { ...answer, arrival_at: '2026-12-23T05:59:00.000Z' }],
    [
      'a campus time that is not the last stop',
      { ...answer, campus_eta_at: '2026-12-23T05:57:00.000Z' },
    ],
    [
      'one stop',
      {
        ...answer,
        arrival_at: STOPS[0].eta_at,
        campus_eta_at: STOPS[0].eta_at,
        stops: [STOPS[0]],
      },
    ],
    [
      'seven stops',
      {
        ...answer,
        stops: [
          STOPS[0],
          ...Array.from({ length: 5 }, (_, i) => ({ ...STOPS[1], seq: i + 1 })),
          { ...STOPS[2], seq: 6 },
        ],
      },
    ],
    ['the stops out of order', { ...answer, stops: [STOPS[0], { ...STOPS[1], seq: 2 }, STOPS[2]] }],
    [
      'no origin first',
      { ...answer, stops: [{ ...STOPS[0], kind: 'pickup' }, STOPS[1], STOPS[2]] },
    ],
    [
      'no destination last',
      { ...answer, stops: [STOPS[0], STOPS[1], { ...STOPS[2], kind: 'pickup' }] },
    ],
    [
      'a stop without an id',
      { ...answer, stops: [STOPS[0], { ...STOPS[1], stop_id: null }, STOPS[2]] },
    ],
    [
      'times going back',
      {
        ...answer,
        stops: [STOPS[0], { ...STOPS[1], eta_at: '2026-12-23T05:10:00.000Z' }, STOPS[2]],
      },
    ],
    [
      'a shift that is not whole seconds',
      { ...answer, shifts: [{ stop_id: at(1).stop_id, shift_s: 1.5 }] },
    ],
    [
      'a shift for no stop of the quote',
      { ...answer, shifts: [{ stop_id: '9b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b99', shift_s: 5 }] },
    ],
    ['a missing estimated flag', { ...answer, estimated: undefined }],
    [
      'a stop time that is not a time',
      { ...answer, stops: [STOPS[0], { ...STOPS[1], eta_at: '2026-12-23T05:40:00' }, STOPS[2]] },
    ],
    [
      'a departure that is not a time',
      {
        ...answer,
        departure_at: '2026-12-23T05:20:00',
        stops: [{ ...STOPS[0], eta_at: '2026-12-23T05:20:00' }, STOPS[1], STOPS[2]],
      },
    ],
    ['a campus time that is not a time', { ...answer, campus_eta_at: 'x' }],
    ['a negative lateness', { ...answer, late_by_s: -1 }],
    ['a lateness that is not whole seconds', { ...answer, late_by_s: 181.5 }],
    ['a route that is not text', { ...answer, route: 5 }],
    ['a promise flag that is not a boolean', { ...answer, breaks_promise: 'yes' }],
    [
      'more shifts than stops',
      {
        ...answer,
        shifts: Array.from({ length: 7 }, () => ({ stop_id: at(1).stop_id, shift_s: 0 })),
      },
    ],
    [
      'an origin in the middle',
      { ...answer, stops: [STOPS[0], { ...STOPS[1], kind: 'origin' }, STOPS[2]] },
    ],
    [
      'a destination in the middle',
      { ...answer, stops: [STOPS[0], { ...STOPS[1], kind: 'destination' }, STOPS[2]] },
    ],
  ])('refuses %s', (_name, value) => {
    expect(parseEditQuote(value)).toBeNull();
  });
});
