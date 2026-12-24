// The C07 edit form's draft (design 06 §9.7): what the fields hold, as text, the rules the server checks (checked
// here first so a mistake is named beside its field; the server decides), and the partial object a save sends.
import type { CampusFields, CampusRow, GeoPolygon } from '@cousj/api-client';

export interface CampusDraft {
  code: string;
  name: string;
  shortName: string;
  /** Comma separated. */
  aliases: string;
  address: string;
  latitude: string;
  longitude: string;
  /** A GeoJSON Polygon as text; empty means the circle around the reference point. */
  outline: string;
  sort: string;
}

export type DraftField = keyof CampusDraft;

const CODE = /^[A-Z]{2,6}(-[A-Z]{2,4})?$/;
export const LATITUDE = [33.05, 34.7] as const;
export const LONGITUDE = [35.1, 36.63] as const;
const MAX_VERTICES = 200;
const EARTH_RADIUS_M = 6_371_000;

export function emptyDraft(): CampusDraft {
  return {
    code: '',
    name: '',
    shortName: '',
    aliases: '',
    address: '',
    latitude: '',
    longitude: '',
    outline: '',
    sort: '0',
  };
}

export function draftOf(campus: CampusRow): CampusDraft {
  const [longitude, latitude] = campus.location.coordinates;
  return {
    code: campus.code,
    name: campus.name,
    shortName: campus.short_name,
    aliases: campus.aliases.join(', '),
    address: campus.address,
    latitude: String(latitude),
    longitude: String(longitude),
    outline: campus.geofence === null ? '' : JSON.stringify(campus.geofence),
    sort: String(campus.sort),
  };
}

const aliasesOf = (text: string): string[] =>
  text
    .split(',')
    .map((alias) => alias.trim())
    .filter((alias) => alias !== '');

export function degrees(text: string, [low, high]: readonly [number, number]): number | null {
  const value = text.trim() === '' ? Number.NaN : Number(text);
  return value >= low && value <= high ? value : null;
}

/** [longitude, latitude] as the server would keep it, or null while either field is not usable. */
export function pointOf(draft: CampusDraft): [number, number] | null {
  const longitude = degrees(draft.longitude, LONGITUDE);
  const latitude = degrees(draft.latitude, LATITUDE);
  return longitude === null || latitude === null ? null : [rounded(longitude), rounded(latitude)];
}

/** The server keeps 5 decimals, so more of them is not a change. */
export const rounded = (value: number): number => Number(value.toFixed(5));

/** Numbers, on the globe: the map library throws at a latitude past 90. */
const isPosition = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length >= 2 &&
  value.every((part) => typeof part === 'number') &&
  Math.abs(value[0] as number) <= 180 &&
  Math.abs(value[1] as number) <= 90;

/** The outline the text holds: null for none, undefined when the text is not a polygon the server would take. */
export function outlineOf(text: string): GeoPolygon | null | undefined {
  if (text.trim() === '') return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  const { type, coordinates } = value as { type?: unknown; coordinates?: unknown };
  if (type !== 'Polygon' || !Array.isArray(coordinates) || coordinates.length === 0)
    return undefined;
  const rings = coordinates as unknown[];
  if (!rings.every((ring) => Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition))) {
    return undefined;
  }
  const vertices = (rings as unknown[][]).reduce((sum, ring) => sum + ring.length, 0);
  if (vertices > MAX_VERTICES) return undefined;
  const snapped = (rings as number[][][]).map((ring) =>
    ring.map(([x = 0, y = 0]): [number, number] => [rounded(x), rounded(y)]),
  );
  return { type, coordinates: snapped };
}

/** The fields the server would refuse, each named once. */
export function checkDraft(
  draft: CampusDraft,
  { create }: { create: boolean },
): Partial<Record<DraftField, true>> {
  const bad: Partial<Record<DraftField, true>> = {};
  const length = (text: string, low: number, high: number) => {
    const size = [...text.trim()].length;
    return size >= low && size <= high;
  };
  if (create && !CODE.test(draft.code.trim())) bad.code = true;
  if (!length(draft.name, 3, 120)) bad.name = true;
  if (!length(draft.shortName, 2, 40)) bad.shortName = true;
  const aliases = aliasesOf(draft.aliases);
  if (aliases.length > 5 || !aliases.every((alias) => length(alias, 2, 40))) bad.aliases = true;
  if (!length(draft.address, 1, 200)) bad.address = true;
  if (degrees(draft.latitude, LATITUDE) === null) bad.latitude = true;
  if (degrees(draft.longitude, LONGITUDE) === null) bad.longitude = true;
  if (outlineOf(draft.outline) === undefined) bad.outline = true;
  if (!/^\d{1,5}$/.test(draft.sort.trim()) || Number(draft.sort) > 32_767) bad.sort = true;
  return bad;
}

/** The fields of a draft in the server's shape. */
function fieldsOf(draft: CampusDraft): CampusFields {
  const point = pointOf(draft);
  const outline = outlineOf(draft.outline);
  return {
    name: draft.name.trim(),
    short_name: draft.shortName.trim(),
    aliases: aliasesOf(draft.aliases),
    address: draft.address.trim(),
    ...(point === null ? {} : { location: { type: 'Point' as const, coordinates: point } }),
    ...(outline === undefined ? {} : { geofence: outline }),
    sort: Number(draft.sort),
  };
}

/**
 * What a save sends for a draft that passed `checkDraft`: for a campus, its id and the keys that changed (nothing
 * at all when none did); for a new one (`null`), every field. Opening and closing is not a form field.
 */
export function campusChanges(campus: CampusRow | null, draft: CampusDraft): CampusFields {
  const next = fieldsOf(draft);
  if (campus === null) {
    const { geofence, ...fields } = next;
    return { code: draft.code.trim(), ...fields, ...(geofence ? { geofence } : {}) };
  }
  const before = fieldsOf(draftOf(campus));
  const changed = (Object.keys(next) as (keyof CampusFields)[]).filter(
    (key) => JSON.stringify(next[key]) !== JSON.stringify(before[key]),
  );
  if (changed.length === 0) return {};
  const picked: CampusFields = Object.fromEntries(changed.map((key) => [key, next[key]]));
  return { id: campus.id, ...picked };
}

/** How far the draft's reference point is from the campus's, in metres; 0 while it cannot be read. */
export function movedMetres(campus: CampusRow, draft: CampusDraft): number {
  const point = pointOf(draft);
  if (point === null) return 0;
  const radians = (value: number) => (value * Math.PI) / 180;
  const [fromLng, fromLat] = campus.location.coordinates;
  const [toLng, toLat] = point;
  const half =
    Math.sin(radians(toLat - fromLat) / 2) ** 2 +
    Math.cos(radians(fromLat)) *
      Math.cos(radians(toLat)) *
      Math.sin(radians(toLng - fromLng) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(half));
}
