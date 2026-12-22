// B38c app part (04 §6.1): the arrival detector, a pure function over the fixes the live task already gets while
// sharing. No native module, no OS geofence (08 L-2), no storage, no log. It holds a streak's first fix and one anchor
// for as long as the car is inside the zone; the event it emits carries buckets and flags only, never a coordinate.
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
  mocked: boolean;
}

export function createArrivalDetector(target: ArrivalTarget): ArrivalDetector {
  let streak: Streak | undefined;
  let lastSure: { at: Point; ts: number } | undefined;
  let teleport = false;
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
        !Number.isFinite(wallMs) ||
        Math.abs(wallMs - fix.timestamp) > MAX_FIX_AGE_MS
      ) {
        return null;
      }
      // a fix of over 50 m neither starts nor breaks a streak
      if (fix.accuracy > ARRIVAL_ACCURACY_MAX_M) return null;
      const here = { latitude: fix.latitude, longitude: fix.longitude };
      if (lastSure !== undefined && fix.timestamp > lastSure.ts) {
        const metresPerSecond =
          distanceM(lastSure.at, here) / ((fix.timestamp - lastSure.ts) / 1000);
        if (metresPerSecond > TELEPORT_SPEED_MS) teleport = true;
      }
      if (lastSure === undefined || fix.timestamp > lastSure.ts) {
        lastSure = { at: here, ts: fix.timestamp };
      }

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
          mocked: false,
        };
      }
      streak.fixes += 1;
      if (fix.mocked === true) streak.mocked = true;
      if (distanceM(streak.anchor, here) > ARRIVAL_DWELL_DRIFT_M) {
        streak.anchor = here; // the car moved on: the dwell starts again from here
        streak.anchorTs = fix.timestamp;
      }
      if (fired) return null;

      const speedOk = fix.speed == null || fix.speed < 0 || fix.speed <= MAX_STOPPED_SPEED_MS;
      const dwell = speedOk && fix.timestamp - streak.anchorTs >= ARRIVAL_DWELL_S * 1000;
      const transit =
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
          mockedSeen: streak.mocked,
          teleportSeen: teleport,
          liveShare: true,
        },
        confirmedAtMs: wallMs,
      };
    },
  };
}
