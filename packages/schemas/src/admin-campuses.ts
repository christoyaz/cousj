// The Campuses calls' answers (C07; 06 §9.7): admin_list_campuses() (one row per campus with its counts),
// admin_upsert_campus (the saved campus), admin_list_places (one row per place), admin_upsert_place and
// admin_set_place_active (the place). The console draws what is parsed here, so a malformed answer is null (a fault,
// never a half-drawn page). The keys are the server's own (snake_case); zod drops every key not named here. The
// coordinates stay GeoJSON ([longitude, latitude], 5 decimals) exactly as the server sends them: they are a campus's
// or a gate's, never a member's. A place's kind stays text, so the page labels a kind this build does not know generically.
import { z } from 'zod';

const instant = z.iso.datetime({ offset: true });
const position = z.tuple([z.number(), z.number()]);

const point = z.object({ type: z.literal('Point'), coordinates: position });
const polygon = z.object({
  type: z.literal('Polygon'),
  coordinates: z.array(z.array(position)),
});

const count = z.number().int().nonnegative();

const campus = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  short_name: z.string(),
  aliases: z.array(z.string()),
  address: z.string(),
  location: point,
  geofence: polygon.nullable(),
  geofence_kind: z.enum(['outline', 'fallback']),
  active: z.boolean(),
  sort: z.number().int(),
  updated_at: instant,
});

const campusRow = campus.extend({
  trips_next_7d: count,
  active_series: count,
  open_pins: count,
  active_gates: count,
});

const place = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: z.string(),
  locality: z.string(),
  district: z.string(),
  location: point,
  campus_id: z.uuid().nullable(),
  campus_code: z.string().nullable(),
  active: z.boolean(),
  updated_at: instant,
});

export type GeoPoint = z.infer<typeof point>;
export type GeoPolygon = z.infer<typeof polygon>;
/** A campus as admin_upsert_campus answers it. */
export type CampusRecord = z.infer<typeof campus>;
/** A campus as the list shows it: the record and the counts. */
export type CampusRow = z.infer<typeof campusRow>;
export type PlaceRow = z.infer<typeof place>;

export function parseAdminCampuses(answer: unknown): CampusRow[] | null {
  const parsed = z.array(campusRow).safeParse(answer);
  return parsed.success ? parsed.data : null;
}

export function parseCampus(answer: unknown): CampusRecord | null {
  const parsed = campus.safeParse(answer);
  return parsed.success ? parsed.data : null;
}

export function parseAdminPlaces(answer: unknown): PlaceRow[] | null {
  const parsed = z.array(place).safeParse(answer);
  return parsed.success ? parsed.data : null;
}

export function parsePlace(answer: unknown): PlaceRow | null {
  const parsed = place.safeParse(answer);
  return parsed.success ? parsed.data : null;
}
