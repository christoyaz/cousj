// What Home may know of the member's position (04 §4.5 rule 2; 05 §10.1; 08 L-2): whether the foreground location
// permission was ALREADY given, and the phone's last known fix. A `location_pin` consent that was withdrawn, or
// that cannot be read, is "no" before the phone is asked anything. Nothing here asks for the permission, starts a
// location update, or keeps the fix: it is handed to the camera rule and dropped. A phone without the module, a
// refused permission or no fix is an answer of "no", never an error.
import * as Location from 'expo-location';
import { readPinConsent } from '../../lib/pin-consent';
import type { LatLng } from '../../map';

export interface HomePosition {
  /** The OS permission was given earlier (from "Use my location"): the position dot is drawn. */
  granted: boolean;
  last: LatLng | null;
}

export async function readHomePosition(): Promise<HomePosition> {
  try {
    if ((await readPinConsent()) !== 'allowed') return { granted: false, last: null };
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return { granted: false, last: null };
    const fix = await Location.getLastKnownPositionAsync();
    const last = fix === null ? null : { lat: fix.coords.latitude, lng: fix.coords.longitude };
    return { granted: true, last };
  } catch {
    return { granted: false, last: null };
  }
}
