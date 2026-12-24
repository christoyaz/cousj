// The pin picker's hand-back (05 M17 Actions: Confirm "returns { point, label } to the caller"; B27, B28). M17
// is a route of its own, so it cannot call back into the screen that opened it: on Confirm it puts the
// confirmed point here for its purpose, then goes back, and the caller takes it when it is focused again. A
// point is taken once, so a stale point never fills a later form; only the last point put for a purpose is
// kept. The point is the snapped one, in WGS84 degrees, as trip-quote's `pin` mode returns it. It is personal
// data and stays in memory: never log it, never store it.

/** What M17 is placing (05 M17's `purpose`). */
/** `home`: the member's own home point, chosen from Edit profile (02 S0-124b). */
export type PinPurpose = 'departure' | 'destination' | 'pickup' | 'dropoff' | 'home';

export interface PickedPoint {
  lat: number;
  lng: number;
  /** The place label (the nearest curated place, or the locality). */
  label: string;
  /** The usual drive to the campus, when `trip-quote` gave it. */
  driveToCampusS?: number;
}

const waiting = new Map<PinPurpose, PickedPoint>();

function inRange(value: number, limit: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= limit;
}

/** M17's Confirm: the point for the caller of `purpose`. Throws on a point that is not in degrees. */
export function putPinResult(purpose: PinPurpose, point: PickedPoint): void {
  if (!inRange(point.lat, 90) || !inRange(point.lng, 180)) {
    throw new RangeError('pin-result: the point is not in degrees');
  }
  waiting.set(purpose, { ...point });
}

/** The caller's take, once: the point put for `purpose`, or null. */
export function takePinResult(purpose: PinPurpose): PickedPoint | null {
  const point = waiting.get(purpose) ?? null;
  waiting.delete(purpose);
  return point;
}
