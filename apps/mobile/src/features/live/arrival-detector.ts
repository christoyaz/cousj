// B38c app part (04 §6.1): the arrival detector, a pure function over the fixes the live task already gets while
// sharing. No native module, no OS geofence (08 L-2), no storage, no log. It holds, in memory for as long as the task
// runs, the dwell anchor and the last accurate position (the 55 m/s jump rule needs the previous fix, inside the zone or
// not); the event it emits carries buckets and flags only, never a coordinate. A new detector is made for each trip.
import type { ArrivalEvidence } from '@cousj/api-client';
import { distanceM, type Fix } from './live-position';

/** `arrival.campus_fallback_radius_m` (04 §6.1): the circle used where the campus has no outline. */
export const CAMPUS_FALLBACK_RADIUS_M = 300;
/** `arrival.accuracy_max_m`: a fix less accurate than this neither starts nor breaks a streak. */
export const ARRIVAL_ACCURACY_MAX_M = 50;
/** `arrival.dwell_s` and `arrival.dwell_drift_m`. */
export const ARRIVAL_DWELL_S = 60;
export const ARRIVAL_DWELL_DRIFT_M = 40;
/** `arrival.confirm_fixes`, and the least span of the fixes that confirm transit. */
export const ARRIVAL_CONFIRM_FIXES = 3;
export const ARRIVAL_TRANSIT_SPAN_S = 30;
/** A valid platform speed above this is not a stopped car (04 §6.1). */
const MAX_STOPPED_SPEED_MS = 1.4;
/** Two accurate fixes implying more than this are a jump (04 §6.1, `teleport_seen`). */
const TELEPORT_SPEED_MS = 55;
/** Fixes closer in time than this are not judged for a jump. */
const TELEPORT_MIN_GAP_S = 5;
/** A fix stamped further than this from the device clock is a cached one (the throttle's own rule). */
const MAX_FIX_AGE_MS = 30_000;
const MAX_DWELL_S = 600;

/** The place to watch: the trip's campus, a circle round its point (the outline comes with a later part). */
export interface ArrivalTarget {
  center: { latitude: number; longitude: number };
  radiusM: number;
}

/** What a confirmation yields: the whitelist's evidence (dwell required) and the device time it was confirmed. */
export interface ArrivalEvent {
  evidence: ArrivalEvidence & { dwellS: number };
  /** The time of the fix that confirmed it (device time), so A = confirmedAtMs - dwellS is the entry however late the fix came. */
  confirmedAtMs: number;
}

export interface ArrivalDetector {
  /** The event when this fix confirms the arrival, else null. `wallMs` is the device clock. Fires once until `rearm`. */
  consider(fix: Fix, wallMs: number): ArrivalEvent | null;
  /** Lets the next confirmation fire again (a report that failed to send). */
  rearm(): void;
}

interface Point {
  latitude: number;
  longitude: number;
}

interface Streak {
  entryTs: number;
  anchor: Point;
  anchorTs: number;
  fixes: number;
}

export function createArrivalDetector(target: ArrivalTarget): ArrivalDetector {
  let streak: Streak | undefined;
  let lastSure: { at: Point; ts: number } | undefined;
  let teleport = false;
  let jumpRef: { at: Point; ts: number } | undefined;
  let mocked = false;
  let fired = false;

  return {
    rearm() {
      fired = false;
    },
    consider(fix, wallMs) {
      if (
        fix.accuracy === null ||
        !Number.isFinite(fix.accuracy) ||
        fix.accuracy < 0 ||
        !Number.isFinite(fix.latitude) ||
        !Number.isFinite(fix.longitude) ||
        !Number.isFinite(fix.timestamp) ||
        Math.abs(fix.latitude) > 90 ||
        Math.abs(fix.longitude) > 180 ||
        (fix.latitude === 0 && fix.longitude === 0) || // the "Null Island" glitch, as the throttle drops it
        !Number.isFinite(wallMs) ||
        Math.abs(wallMs - fix.timestamp) > MAX_FIX_AGE_MS
      ) {
        return null;
      }
      // a mock flag counts wherever the fix lies and however sure it is, for the whole session
      if (fix.mocked === true) mocked = true;
      // a fix of over 50 m neither starts nor breaks a streak
      if (fix.accuracy > ARRIVAL_ACCURACY_MAX_M) return null;
      // a repeated fix, or one that arrives out of order, is not a new one
      if (lastSure !== undefined && fix.timestamp <= lastSure.ts) return null;
      const here = { latitude: fix.latitude, longitude: fix.longitude };
      // The jump rule compares with a reference fix that moves on only once a pair is judged (5 s or more apart), so a
      // stream of fixes a second apart is judged over the first 5 s, never skipped for good. Over 5 s, two fixes each
      // sure to 50 m cannot read 55 m/s apart by noise alone (100 m / 5 s is 20 m/s).
      if (jumpRef === undefined) {
        jumpRef = { at: here, ts: fix.timestamp };
      } else {
        const seconds = (fix.timestamp - jumpRef.ts) / 1000;
        if (seconds >= TELEPORT_MIN_GAP_S) {
          if (distanceM(jumpRef.at, here) / seconds > TELEPORT_SPEED_MS) teleport = true;
          jumpRef = { at: here, ts: fix.timestamp };
        }
      }
      lastSure = { at: here, ts: fix.timestamp };

      if (distanceM(target.center, here) > target.radiusM) {
        streak = undefined; // an accurate fix outside resets it
        return null;
      }
      if (streak === undefined) {
        streak = {
          entryTs: fix.timestamp,
          anchor: here,
          anchorTs: fix.timestamp,
          fixes: 0,
        };
      }
      streak.fixes += 1;
      if (distanceM(streak.anchor, here) > ARRIVAL_DWELL_DRIFT_M) {
        streak.anchor = here; // the car moved on: the dwell starts again from here
        streak.anchorTs = fix.timestamp;
      }
      if (fired) return null;

      const speedOk = fix.speed == null || fix.speed < 0 || fix.speed <= MAX_STOPPED_SPEED_MS;
      const dwell = speedOk && fix.timestamp - streak.anchorTs >= ARRIVAL_DWELL_S * 1000;
      // driving inside the zone to a car park: 3 fixes over 30 s, and this fix itself moved on (over 40 m from the
      // anchor). A queue is waited out by the dwell instead, even one the car drove into (04 §6.6: a 45 s queue
      // followed by leaving gives no event).
      const transit =
        streak.anchorTs === fix.timestamp &&
        streak.fixes >= ARRIVAL_CONFIRM_FIXES &&
        fix.timestamp - streak.entryTs >= ARRIVAL_TRANSIT_SPAN_S * 1000;
      if (!dwell && !transit) return null;

      fired = true;
      const sinceEntryS = Math.max(0, (fix.timestamp - streak.entryTs) / 1000);
      const dwellS = Math.min(MAX_DWELL_S, Math.floor(sinceEntryS / 10) * 10);
      return {
        evidence: {
          distBucket: 'le150', // inside the campus zone (04 §6.2)
          accBucket: fix.accuracy <= 20 ? 'le20' : 'le50',
          dwellS,
          mockedSeen: mocked,
          teleportSeen: teleport,
          liveShare: true,
        },
        // the fix's own time, so the server's A = client_ts - dwell_s is the entry however late the fix was delivered
        confirmedAtMs: fix.timestamp,
      };
    },
  };
}
