// B38a client part 1 (04 §5.4; 08 L-1): what the driver's task puts on the live: topic, and when. Pure functions:
// no native module, no storage, no log. A coordinate lives in these objects only as long as one call.
import { LIVE_ETA_MAX_STOPS, type LiveEta, type LivePos } from '@cousj/schemas';

/** The part of an expo-location fix the rules read. */
export interface Fix {
  latitude: number;
  longitude: number;
  /** Radius of uncertainty in metres; null when the platform gave none. */
  accuracy: number | null;
  /** Degrees clockwise from north; null or negative when the platform has none. */
  heading: number | null;
  /** Milliseconds since the epoch. */
  timestamp: number;
  /** Android's mock flag; read by the arrival detector only, never sent (04 §5.4: no mock flag on the wire). */
  mocked?: boolean;
  /** Metres per second; null or negative when the platform has none (iOS reports a negative speed when invalid). */
  speed?: number | null;
}

// The wire shape lives in @cousj/schemas, so the sender (api-client) and the watcher parse the same one.
export type { LiveEta, LivePos } from '@cousj/schemas';

/** What the throttle decided to send: the position fields only. */
export interface PosFields {
  status: 'starting' | 'moving';
  lat?: number;
  lng?: number;
  acc?: number;
  hdg?: number;
}

/** A fix less accurate than this is not broadcast (04 §5.4). */
export const MAX_BROADCAST_ACCURACY_M = 100;
/** With the wall clock given, a fix older than this, or stamped further ahead, is dropped (a cached fix). */
export const MAX_FIX_AGE_MS = 30_000;
/** Where sharing began is taken only from a fix this accurate (04 §5.4's limit for arrival detection). */
export const MAX_ORIGIN_ACCURACY_M = 50;
/** The least time between two sends. */
export const MIN_GAP_MS = 5000;
/** The least move that earns a send once MIN_GAP_MS has passed. */
export const MIN_MOVE_M = 20;
/** The longest silence while the app runs: a heartbeat goes out after it. */
export const HEARTBEAT_MS = 30_000;
/** `live.start_mask_m` (04 §9): no coordinate inside this radius of where sharing began. */
export const DEFAULT_START_MASK_M = 250;

interface Point {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_M = 6_371_000;

/** The great-circle distance in metres (haversine). */
export function distanceM(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Up to the next 10 m, so a payload never claims a better fix than the phone had. */
export function roundAccuracy(metres: number): number {
  return Math.ceil(metres / 10) * 10;
}

/** To the nearest 15°, in 0 to 345. */
export function roundHeading(degrees: number): number {
  return (Math.round(degrees / 15) * 15) % 360;
}

const round4 = (degrees: number): number => Math.round(degrees * 10_000) / 10_000;

const MAX_ETA_S = 86_399;
const wholeSeconds = (s: number): number => Math.min(MAX_ETA_S, Math.max(0, Math.round(s)));

/**
 * The eta as the schema accepts it (review round 1, L-2, L-3): whole seconds in 0..86399, at most 4 stops, in
 * route order with strictly rising `seq`; an overdue stop reads 0, and an entry that is not a number is left out,
 * so one bad ETA never makes the schema refuse the message and silence the position with it.
 */
function cleanEta(eta: LiveEta): LiveEta {
  const stops: LiveEta['stops'] = [];
  let last = 0;
  for (const stop of eta.stops) {
    if (stops.length === LIVE_ETA_MAX_STOPS) break;
    if (!Number.isInteger(stop.seq) || stop.seq <= last || !Number.isFinite(stop.s)) continue;
    last = stop.seq;
    stops.push({ seq: stop.seq, s: wholeSeconds(stop.s) });
  }
  const out: LiveEta = { stops, src: eta.src };
  if (eta.campus_s !== undefined && Number.isFinite(eta.campus_s)) {
    out.campus_s = wholeSeconds(eta.campus_s);
  }
  return out;
}

/** The message of 04 §5.4: coordinates to 4 decimals (about 11 m), and no speed, altitude or mock flag. */
export function buildPos(input: {
  seq: number;
  ts: number;
  fields: PosFields;
  eta: LiveEta;
}): LivePos {
  const { fields } = input;
  const pos: LivePos = {
    v: 2,
    seq: input.seq,
    ts: Math.round(input.ts), // an iOS fix time can carry a fraction of a millisecond
    status: fields.status,
    eta: cleanEta(input.eta),
  };
  if (fields.status === 'moving') {
    if (fields.lat !== undefined) pos.lat = round4(fields.lat);
    if (fields.lng !== undefined) pos.lng = round4(fields.lng);
    if (fields.acc !== undefined) pos.acc = fields.acc;
    if (fields.hdg !== undefined) pos.hdg = fields.hdg;
  }
  return pos;
}

export interface Throttle {
  /**
   * The fields to send for this fix, or null to send nothing. A fix the throttle lets through counts as sent:
   * a failed send is made up by the next fix that is due, at most a heartbeat later. The fields still hold the
   * raw position: only `buildPos`'s output, rounded, may go on the wire. `nowMs` is the time the spacing is
   * measured in (the fix's own); `wallMs` is the device clock and is required: a cached fix of minutes or days
   * ago would otherwise be taken for where sharing began (security review, round 2), and a caller that left it
   * out switched the check off (L5). A time that goes backwards counts as no time passed: the fix is dropped.
   */
  consider(fix: Fix, nowMs: number, wallMs: number): PosFields | null;
}

/**
 * The send rules of 04 §5.4: a fix over 100 m of accuracy is dropped; the first usable fix is where sharing
 * began (and only a fix accurate to 50 m can be that, so a coarse fix cannot move the zone); while the car may be
 * within the start-zone radius of it the message is `starting` with no coordinates, and the zone is lifted for good
 * once the car has certainly left it, that is when the fix's distance from the start exceeds the radius by more
 * than the fix's own uncertainty; after that a message goes out when 5 s have passed since
 * the last one and the car moved 20 m from the last position sent, or 30 s have passed (the heartbeat).
 */
export function createThrottle(options: { startMaskM?: number }): Throttle {
  const maskM = options.startMaskM ?? DEFAULT_START_MASK_M;
  let origin: Point | undefined;
  let left = false;
  let lastSentAt: number | undefined;
  let lastSentWall: number | undefined;
  let lastSentPoint: Point | undefined;

  return {
    consider(fix, nowMs, wallMs) {
      if (
        fix.accuracy === null ||
        !Number.isFinite(fix.accuracy) ||
        fix.accuracy < 0 ||
        fix.accuracy > MAX_BROADCAST_ACCURACY_M ||
        !Number.isFinite(fix.latitude) ||
        !Number.isFinite(fix.longitude) ||
        Math.abs(fix.latitude) > 90 ||
        Math.abs(fix.longitude) > 180 ||
        (fix.latitude === 0 && fix.longitude === 0) || // the "Null Island" glitch
        !Number.isFinite(nowMs) ||
        !Number.isFinite(wallMs) ||
        !Number.isFinite(fix.timestamp) ||
        Math.abs(wallMs - fix.timestamp) > MAX_FIX_AGE_MS
      ) {
        return null;
      }
      const here = { latitude: fix.latitude, longitude: fix.longitude };
      if (origin === undefined && fix.accuracy <= MAX_ORIGIN_ACCURACY_M) origin = here;
      if (!left && origin !== undefined && distanceM(origin, here) - fix.accuracy > maskM) {
        left = true;
      }
      // Fix times are within 30 s of the wall clock, and the wall clock only moves forward unless the device clock
      // is set back: if it reads earlier than at the last send, forget that send, or sharing would go dark until
      // the clock caught up. A set-back smaller than the time since the last send is not seen and only adds to the wait
      // (a driver setting their own clock back again and again; nothing leaks). A fix
      // time before the last send is otherwise no time passed (L5): stamps that run backwards cannot bypass
      // the 5 s spacing.
      if (lastSentWall !== undefined && lastSentWall > wallMs) {
        lastSentAt = undefined;
        lastSentWall = undefined;
      }
      const gap = lastSentAt === undefined ? Infinity : Math.max(0, nowMs - lastSentAt);

      if (!left) {
        // inside the start zone: only the first message and the heartbeat, never a coordinate
        if (lastSentAt !== undefined && gap < HEARTBEAT_MS) return null;
        lastSentAt = Math.max(lastSentAt ?? nowMs, nowMs);
        lastSentWall = wallMs;
        return { status: 'starting' };
      }
      const moved = lastSentPoint === undefined ? Infinity : distanceM(lastSentPoint, here);
      if (gap < MIN_GAP_MS || (moved < MIN_MOVE_M && gap < HEARTBEAT_MS)) return null;
      lastSentAt = Math.max(lastSentAt ?? nowMs, nowMs);
      lastSentWall = wallMs;
      lastSentPoint = here;
      const fields: PosFields = {
        status: 'moving',
        lat: fix.latitude,
        lng: fix.longitude,
        acc: roundAccuracy(fix.accuracy),
      };
      if (
        fix.heading !== null &&
        Number.isFinite(fix.heading) &&
        fix.heading >= 0 &&
        fix.heading <= 360
      )
        fields.hdg = roundHeading(fix.heading);
      return fields;
    },
  };
}
