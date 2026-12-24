// The saved rides' answers (B91; 05 M69; review-log X7-2): one row of list_saved_searches() and save_search(), and
// delete_saved_search()'s id. Built by 20261223230000_b91_saved_rides.sql. The pin is personal data.
import { z } from 'zod';

/** One saved ride. `weekdays` is a bit per day, Monday = 1 to Sunday = 64; the window is Beirut wall clock. */
export interface SavedSearch {
  id: string;
  campusId: string;
  direction: 'to_campus' | 'from_campus';
  pin: { lat: number; lng: number };
  pointLabel: string;
  weekdays: number;
  windowStart: string;
  windowEnd: string;
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const row = z.object({
  id: z.uuid(),
  campus_id: z.uuid(),
  direction: z.enum(['to_campus', 'from_campus']),
  pin: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  point_label: z.string().min(1),
  weekdays: z.int().min(1).max(127),
  window_start: time,
  window_end: time,
});

export function parseSavedSearch(data: unknown): SavedSearch | null {
  const parsed = row.safeParse(data);
  if (!parsed.success) return null;
  const r = parsed.data;
  return {
    id: r.id,
    campusId: r.campus_id,
    direction: r.direction,
    pin: r.pin,
    pointLabel: r.point_label,
    weekdays: r.weekdays,
    windowStart: r.window_start,
    windowEnd: r.window_end,
  };
}

export function parseSavedSearches(data: unknown): SavedSearch[] | null {
  if (!Array.isArray(data)) return null;
  const rows = data.map(parseSavedSearch);
  return rows.every((r) => r !== null) ? rows : null;
}

export function parseSavedSearchDeleted(data: unknown): { id: string } | null {
  const parsed = z.object({ id: z.uuid() }).safeParse(data);
  return parsed.success ? parsed.data : null;
}
