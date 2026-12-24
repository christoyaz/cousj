// The pure part of eta-live (B38b; 04 §5.6): the body's shape, who the token names, whether the live session still
// runs for that member, which stops the legs are asked for, and the answer's shape. No I/O, and nothing here logs.
import { round5, type LngLat } from '../_shared/geo.ts';

/** An error the app reads as an RPC's (03 §1.3): the body is {code, message, details, hint}. */
export class EtaLiveError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: Record<string, unknown>;
  constructor(status: number, code: string, detail: Record<string, unknown>) {
    super(code);
    this.name = 'EtaLiveError';
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
  body(): { code: string; message: string; details: string; hint: string } {
    return {
      code: `PT${String(this.status)}`,
      message: this.code,
      details: JSON.stringify(this.detail),
      hint: `errors.${this.code}`,
    };
  }
}

/** A car with 4 passengers has 8 stops; 12 leaves room, and the legs are one OSRM call. */
export const MAX_REMAINING = 12;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEYS = new Set(['session_id', 'pos', 'remaining_seqs']);

const invalid = (field: string, rule: string): EtaLiveError =>
  new EtaLiveError(400, 'invalid_input', { field, rule });

export interface EtaLiveRequest {
  sessionId: string;
  /** [lng, lat], 5 decimals (about 1 m). */
  pos: LngLat;
  remainingSeqs: number[];
}

export function parseRequest(raw: unknown): EtaLiveRequest {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    throw invalid('body', 'object');
  const body = raw as Record<string, unknown>;
  const unknown = Object.keys(body)
    .filter((k) => !KEYS.has(k))
    .sort()[0];
  if (unknown !== undefined) throw invalid(unknown, 'unknown_key');
  if (typeof body.session_id !== 'string' || !UUID.test(body.session_id))
    throw invalid('session_id', 'uuid');
  const pos = body.pos as Record<string, unknown> | null | undefined;
  const lat = pos?.lat;
  const lng = pos?.lng;
  if (
    typeof pos !== 'object' ||
    pos === null ||
    Object.keys(pos).some((k) => k !== 'lat' && k !== 'lng') ||
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !(Math.abs(lat) <= 90) ||
    !(Math.abs(lng) <= 180)
  ) {
    throw invalid('pos', 'lat_lng');
  }
  const seqs = body.remaining_seqs;
  if (!Array.isArray(seqs)) throw invalid('remaining_seqs', 'array');
  if (seqs.length > MAX_REMAINING) throw invalid('remaining_seqs', 'max_length');
  if (!seqs.every((s) => Number.isInteger(s) && (s as number) >= 0))
    throw invalid('remaining_seqs', 'seq');
  if (new Set(seqs).size !== seqs.length) throw invalid('remaining_seqs', 'unique');
  return {
    sessionId: body.session_id.toLowerCase(),
    pos: [round5(lng), round5(lat)],
    remainingSeqs: seqs as number[],
  };
}

/**
 * The `sub` of a bearer token, lower-cased, or null. The signature is not checked here: the caller reads this only
 * after PostgREST has accepted the same token (the session read), which is the one check of it.
 */
export function tokenSubject(authorization: string): string | null {
  const part = authorization.replace(/^Bearer /, '').split('.')[1];
  if (part === undefined) return null;
  try {
    const padded = part.replace(/-/g, '+').replace(/_/g, '/');
    const text = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
    const claims = JSON.parse(text) as Record<string, unknown> | null;
    const sub = claims?.sub;
    return typeof sub === 'string' && UUID.test(sub) ? sub.toLowerCase() : null;
  } catch {
    return null;
  }
}

export interface LiveSession {
  tripId: string;
  driverId: string | null;
  expiresAtMs: number;
  ended: boolean;
}

/** The answer of `GET live_sessions?id=eq.…`: one row, or none (RLS hides it, or it does not exist). */
export function readSession(raw: unknown): LiveSession | null {
  if (!Array.isArray(raw) || raw.length > 1) throw new Error('session: shape');
  if (raw.length === 0) return null;
  const row = raw[0] as Record<string, unknown> | null;
  const expiresAtMs = typeof row?.expires_at === 'string' ? Date.parse(row.expires_at) : Number.NaN;
  if (
    typeof row !== 'object' ||
    row === null ||
    typeof row.trip_id !== 'string' ||
    !UUID.test(row.trip_id) ||
    (row.driver_id !== null && (typeof row.driver_id !== 'string' || !UUID.test(row.driver_id))) ||
    Number.isNaN(expiresAtMs) ||
    (row.ended_at !== null && typeof row.ended_at !== 'string')
  ) {
    throw new Error('session: shape');
  }
  return {
    tripId: row.trip_id.toLowerCase(),
    driverId: row.driver_id === null ? null : (row.driver_id as string).toLowerCase(),
    expiresAtMs,
    ended: row.ended_at !== null,
  };
}

/** 04 §5.6 step 1: the caller is the session's driver and the session is active. A watcher learns nothing. */
export function sessionGate(session: LiveSession, sub: string | null, nowMs: number): void {
  if (sub === null || session.driverId === null || session.driverId !== sub.toLowerCase())
    throw new EtaLiveError(404, 'not_found', { field: 'session_id' });
  if (session.ended || nowMs >= session.expiresAtMs)
    throw new EtaLiveError(409, 'invalid_state', { state: 'ended', allowed: ['active'] });
}

export interface NavStop {
  /** The campus has no seq. */
  seq: number | null;
  kind: 'pickup' | 'dropoff' | 'campus' | 'destination';
  point: LngLat;
}

const KINDS = new Set(['pickup', 'dropoff', 'campus', 'destination']);

/** get_navigation_stops' answer (B38): the stops still to reach, in route order, with coordinates; labels are dropped. */
export function readNavStops(raw: unknown): NavStop[] {
  const stops = (raw as { stops?: unknown } | null)?.stops;
  if (!Array.isArray(stops)) throw new Error('navigation stops: shape');
  return stops.map((s: unknown) => {
    const stop = s as Record<string, unknown> | null;
    const seq = stop?.seq;
    const lat = stop?.lat;
    const lng = stop?.lng;
    if (
      typeof stop !== 'object' ||
      stop === null ||
      typeof stop.kind !== 'string' ||
      !KINDS.has(stop.kind) ||
      (stop.kind === 'campus' ? seq !== null : !(Number.isInteger(seq) && (seq as number) >= 0)) ||
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      !(Math.abs(lat) <= 90) ||
      !(Math.abs(lng) <= 180)
    ) {
      throw new Error('navigation stops: shape');
    }
    return { seq: seq as number | null, kind: stop.kind as NavStop['kind'], point: [lng, lat] };
  });
}

export interface RoutePlan {
  points: LngLat[];
  seqs: (number | null)[];
  kinds: NavStop['kind'][];
}

/** What the phone turns leg times into arrival times with (04 §5.6): the hour's factor and the pickup dwell. */
export interface NavTiming {
  todFactor: number;
  dwellS: number;
}

export function readNavTiming(raw: unknown): NavTiming {
  const answer = raw as { tod_factor?: unknown; dwell_s?: unknown } | null;
  const todFactor = answer?.tod_factor;
  const dwellS = answer?.dwell_s;
  if (
    typeof todFactor !== 'number' ||
    !(todFactor > 0 && todFactor <= 10) ||
    typeof dwellS !== 'number' ||
    !Number.isInteger(dwellS) ||
    dwellS < 0
  ) {
    throw new Error('navigation timing: shape');
  }
  return { todFactor, dwellS };
}

/**
 * The stops the legs are asked for, in the server's route order: the campus always, any other stop only while the
 * device still counts it (`remaining_seqs`). A seq the server no longer has pending is left out; one the device
 * forgot is never added, so the device decides what it shows and the server what is real.
 */
export function planRoute(nav: NavStop[], remaining: number[]): RoutePlan {
  const keep = nav.filter(
    (s) => s.kind === 'campus' || (s.seq !== null && remaining.includes(s.seq)),
  );
  return {
    points: keep.map((s) => s.point),
    seqs: keep.map((s) => s.seq),
    kinds: keep.map((s) => s.kind),
  };
}

/**
 * `{legs_s, seqs, kinds, tod_factor, dwell_s}`: leg i is the free-flow drive from the stop before it (the position
 * for the first) to `seqs[i]`, a `kinds[i]`.
 */
export function legsAnswer(durationsS: number[], plan: RoutePlan, timing: NavTiming) {
  if (durationsS.length !== plan.seqs.length) throw new Error('legs: count');
  return {
    legs_s: durationsS,
    seqs: plan.seqs,
    kinds: plan.kinds,
    tod_factor: timing.todFactor,
    dwell_s: timing.dwellS,
  };
}
