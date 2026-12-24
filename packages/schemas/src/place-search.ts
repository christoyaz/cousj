// search_places(p_query)'s answer (B94; review-log X7-5; 05 M17), as 20261225040000_b94_search_places.sql builds
// it: at most 8 public places or towns, each a name, its area and its point. Parsed before use; a malformed
// answer, or one malformed row, is null as a whole. The server's order (best match first) is kept.
import { z } from 'zod';

/** `locality` is a town or village: it has no spot of its own, and is shown as an area. */
export interface PlaceHit {
  id: string;
  name: string;
  area: boolean;
  locality: string;
  district: string;
  point: { lat: number; lng: number };
}

export const PLACE_SEARCH_MIN = 2;
export const PLACE_SEARCH_MAX = 60;
export const PLACE_HITS_MAX = 8;

const text = z.string().min(1).max(120);

const hit = z.object({
  id: z.uuid(),
  name: text,
  kind: z.enum(['landmark', 'highway_exit', 'meeting_point', 'locality']),
  locality: text,
  district: text,
  point: z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
});

const hits = z
  .array(hit)
  .max(PLACE_HITS_MAX)
  .refine((all) => new Set(all.map((h) => h.id.toLowerCase())).size === all.length);

export function parsePlaceHits(answer: unknown): readonly PlaceHit[] | null {
  const parsed = hits.safeParse(answer);
  if (!parsed.success) return null;
  return parsed.data.map(({ id, name, kind, locality, district, point }) => ({
    id,
    name,
    area: kind === 'locality',
    locality,
    district,
    point: { lat: point.lat, lng: point.lng },
  }));
}
