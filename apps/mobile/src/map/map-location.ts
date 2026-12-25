// Location for the map (Q8b, the student's answer of Wed 9 Dec 2026; 08 §16.2, BR-07.1, L-2; 05 §10.1):
// foreground only, asked once, the first time a map that needs the position opens, never at app start. The OS
// prompt comes only after our explainer and a tap on Continue (BR-07.1); "Not now" asks nothing. Later opens
// only read the answer, with no prompt. A refusal, or any error, gives "refused", and the map works without
// the member's position: a pin is placed by hand. Nothing here sends, stores or logs a position.
// "Use my location" (05 §10.1, locateMe): a tap reads the position once; with no permission it explains first
// (the same explainer), then asks. Foreground only: the point is handed to the camera and not kept by us (MapLibre keeps its last fix in memory,
// never on disk, never sent).
export type MapLocationAccess = 'granted' | 'refused';

/** A fix as the phone gives it; `accuracyM` is the radius it claims (null when it claims none). */
export type PositionFix = { lat: number; lng: number; accuracyM: number | null };

/** Past this radius a fix is the approximate one (05 §10.1: "Approximate location: move the pin..."). */
export const APPROXIMATE_M = 500;

/** What the platform gives; `request` may show the OS prompt, `check` never does. */
export type MapLocationPorts = {
  wasAsked: () => Promise<boolean>;
  markAsked: () => Promise<void>;
  request: () => Promise<boolean>;
  check: () => Promise<boolean>;
  /** One fix, in the foreground; null when there is none in time (location services off, no signal). */
  position: () => Promise<PositionFix | null>;
  /** With location services off, offers to turn them on (05 §10.1); true when a new read is worth it. */
  enableServices?: () => Promise<boolean>;
};

// Two maps that open together share one answer, so the member sees one prompt.
const pending = new WeakMap<MapLocationPorts, Promise<MapLocationAccess>>();
// The OS prompt is one at a time (Android answers a second, overlapping request as denied): asks that reach it
// together, the map's open and the button, share one request.
const requesting = new WeakMap<MapLocationPorts, Promise<boolean>>();

function requestOnce(ports: MapLocationPorts): Promise<boolean> {
  const inFlight = requesting.get(ports);
  if (inFlight) return inFlight;
  const answer = ports.request().finally(() => requesting.delete(ports));
  requesting.set(ports, answer);
  return answer;
}

/** The in-app explainer: true once the member taps Continue, false for Not now. */
export type ExplainLocation = () => Promise<boolean>;

async function ask(
  ports: MapLocationPorts,
  explain: ExplainLocation,
  onGranted?: () => void,
): Promise<MapLocationAccess> {
  try {
    if (await ports.wasAsked()) return (await ports.check()) ? 'granted' : 'refused';
    // Recorded before the explainer shows, so a crash or a second map never asks twice
    await ports.markAsked();
    if (!(await explain())) return 'refused';
    if (!(await requestOnce(ports))) return 'refused';
    onGranted?.();
    return 'granted';
  } catch {
    return 'refused';
  }
}

/** `onGranted` runs once when the OS grant was given just now (the consent is recorded then), never on a later open. */
export function locationOnMapOpen(
  ports: MapLocationPorts,
  explain: ExplainLocation,
  onGranted?: () => void,
): Promise<MapLocationAccess> {
  const inFlight = pending.get(ports);
  if (inFlight) return inFlight;
  const answer = ask(ports, explain, onGranted).finally(() => pending.delete(ports));
  pending.set(ports, answer);
  return answer;
}

/** What "Use my location" came to (05 §10.1). `fresh`: the OS grant was given by this tap. */
export type LocateOutcome =
  | { kind: 'found'; point: { lat: number; lng: number }; approximate: boolean; fresh: boolean }
  /** Not now on the explainer: nothing more happens. */
  | { kind: 'declined' }
  /** The OS refused: the S-PERM sheet with Open settings. */
  | { kind: 'off' }
  /** Permitted, but no position (location services off, or no fix in time). */
  | { kind: 'servicesOff' };

export async function locateMe(
  ports: MapLocationPorts,
  explain: ExplainLocation,
): Promise<LocateOutcome> {
  try {
    let fresh = false;
    if (!(await ports.check())) {
      if (!(await explain())) return { kind: 'declined' };
      if (!(await requestOnce(ports))) return { kind: 'off' };
      fresh = true;
    }
    let fix = await ports.position();
    if (fix === null && (await ports.enableServices?.())) fix = await ports.position();
    if (fix === null) return { kind: 'servicesOff' };
    return {
      kind: 'found',
      point: { lat: fix.lat, lng: fix.lng },
      approximate: fix.accuracyM !== null && fix.accuracyM > APPROXIMATE_M,
      fresh,
    };
  } catch {
    return { kind: 'servicesOff' };
  }
}
