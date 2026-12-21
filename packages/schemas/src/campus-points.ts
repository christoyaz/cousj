// The campuses' points (02 §6.2.1; 05 M11): where each active campus is, for Home's map. A campus is a public place,
// so its point may be read by every member (campuses_select). PostgREST gives the `geography(Point)` column as hex
// EWKB, the form PostGIS writes; a GeoJSON Point is read too. Anything else, or a point outside the globe, makes the
// list null as a whole, so the map never shows part of the list as if it were all of it.
import { z } from 'zod';

/** One active campus on the map: `at` is the campus's own point (lat, lng). */
export interface CampusPoint {
  id: string;
  code: string;
  shortName: string;
  at: { lat: number; lng: number };
}

const POINT = 1;
const HAS_SRID = 0x20000000;

/** The longitude and latitude of a hex (E)WKB 2D point, or null. */
function ewkbPoint(hex: string): [number, number] | null {
  if (!/^(?:[0-9a-fA-F]{2})+$/.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  const view = new DataView(bytes.buffer);
  const order = bytes[0];
  if (order !== 0 && order !== 1) return null;
  const little = order === 1;
  if (bytes.length < 5) return null;
  const type = view.getUint32(1, little);
  if (type !== POINT && type !== (POINT | HAS_SRID)) return null;
  const at = type === POINT ? 5 : 9;
  if (bytes.length !== at + 16) return null;
  return [view.getFloat64(at, little), view.getFloat64(at + 8, little)];
}

const geoJsonPoint = z.object({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number(), z.number()]),
});

const location = z.union([
  z.string().transform(ewkbPoint),
  geoJsonPoint.transform((p) => p.coordinates),
]);

const row = z
  .object({
    id: z.uuid(),
    // campuses_code_chk.
    code: z.string().regex(/^[A-Z]{2,6}(-[A-Z]{2,4})?$/),
    short_name: z.string().min(1),
    location,
  })
  .transform((r, ctx) => {
    const [lng, lat] = r.location ?? [Number.NaN, Number.NaN];
    if (!(Math.abs(lng) <= 180 && Math.abs(lat) <= 90)) {
      ctx.addIssue({ code: 'custom', message: 'campus point is not a place on the globe' });
      return z.NEVER;
    }
    return { id: r.id, code: r.code, shortName: r.short_name, at: { lat, lng } };
  });

export function parseCampusPoints(answer: unknown): CampusPoint[] | null {
  const parsed = z.array(row).safeParse(answer);
  return parsed.success ? parsed.data : null;
}
