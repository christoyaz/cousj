// The gate form's draft (design 06 §9.7, Places): the fields as text, the rules the server checks (checked here first;
// the server decides, the 1,000 m limit included), and the partial object a save sends.
import type { PlaceFields, PlaceRow } from '@cousj/api-client';
import { degrees, LATITUDE, LONGITUDE, rounded } from './draft';

/** 02 §6.2.2's districts: stored data, shown as stored. */
export const DISTRICTS = [
  'Beirut',
  'Metn',
  'Kesrouan',
  'Baabda',
  'Koura',
  'Tripoli',
  'Saida',
  'Zahle',
  'Other',
] as const;

export interface GateDraft {
  name: string;
  locality: string;
  district: string;
  latitude: string;
  longitude: string;
}

export const emptyGate = (): GateDraft => ({
  name: '',
  locality: '',
  district: '',
  latitude: '',
  longitude: '',
});

export function gateOf(gate: PlaceRow): GateDraft {
  const [longitude, latitude] = gate.location.coordinates;
  return {
    name: gate.name,
    locality: gate.locality,
    district: gate.district,
    latitude: String(latitude),
    longitude: String(longitude),
  };
}

export function checkGate(draft: GateDraft): Partial<Record<keyof GateDraft, true>> {
  const bad: Partial<Record<keyof GateDraft, true>> = {};
  const length = (text: string, low: number) => {
    const size = [...text.trim()].length;
    return size >= low && size <= 120;
  };
  if (!length(draft.name, 3)) bad.name = true;
  if (!length(draft.locality, 1)) bad.locality = true;
  if (!(DISTRICTS as readonly string[]).includes(draft.district)) bad.district = true;
  if (degrees(draft.latitude, LATITUDE) === null) bad.latitude = true;
  if (degrees(draft.longitude, LONGITUDE) === null) bad.longitude = true;
  return bad;
}

function fieldsOf(draft: GateDraft): PlaceFields {
  const longitude = degrees(draft.longitude, LONGITUDE) ?? 0;
  const latitude = degrees(draft.latitude, LATITUDE) ?? 0;
  return {
    name: draft.name.trim(),
    locality: draft.locality.trim(),
    district: draft.district,
    location: { type: 'Point', coordinates: [rounded(longitude), rounded(latitude)] },
  };
}

/**
 * What a save sends for a draft that passed `checkGate`: for a gate, its id and the keys that changed (nothing at all
 * when none did); for a new one (`null`), every field with its kind and campus.
 */
export function gateChanges(
  campusId: string,
  gate: PlaceRow | null,
  draft: GateDraft,
): PlaceFields {
  const next = fieldsOf(draft);
  if (gate === null) return { kind: 'campus_gate', campus_id: campusId, ...next };
  const before = fieldsOf(gateOf(gate));
  const changed = (Object.keys(next) as (keyof PlaceFields)[]).filter(
    (key) => JSON.stringify(next[key]) !== JSON.stringify(before[key]),
  );
  if (changed.length === 0) return {};
  const picked: PlaceFields = Object.fromEntries(changed.map((key) => [key, next[key]]));
  return { id: gate.id, ...picked };
}
