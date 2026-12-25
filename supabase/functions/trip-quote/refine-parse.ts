// The body of trip-quote's refine mode (B30 part 1b-ii; 04 §2.3): the pin and the trips to refine, parsed strictly.
import { QuoteError, type Direction } from './quote.ts';
import { MAX_REFINE_TRIPS } from './refine.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEYS = new Set(['mode', 'campus_id', 'direction', 'point', 'trip_ids']);
const invalid = (field: string, rule: string): QuoteError =>
  new QuoteError(400, 'invalid_input', { field, rule });

export interface ParsedRefine {
  mode: 'refine';
  campusId: string;
  direction: Direction;
  lat: number;
  lng: number;
  tripIds: string[];
}

/** The body of a `refine` call: exactly five keys, one to ten distinct trip ids (no time: nothing is timed). */
export function parseRefine(body: Record<string, unknown>): ParsedRefine {
  const unknown = Object.keys(body)
    .filter((k) => !KEYS.has(k))
    .sort()[0];
  if (unknown !== undefined) throw invalid(unknown, 'unknown_key');
  if (typeof body.campus_id !== 'string' || !UUID.test(body.campus_id))
    throw invalid('campus_id', 'uuid');
  if (body.direction !== 'to_campus' && body.direction !== 'from_campus')
    throw invalid('direction', 'one_of');
  const point = body.point as Record<string, unknown> | null | undefined;
  const lat = point?.lat;
  const lng = point?.lng;
  if (
    typeof point !== 'object' ||
    point === null ||
    Object.keys(point).some((k) => k !== 'lat' && k !== 'lng') ||
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !(Math.abs(lat) <= 90) ||
    !(Math.abs(lng) <= 180)
  )
    throw invalid('pin', 'lat_lng');
  const ids = body.trip_ids;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_REFINE_TRIPS)
    throw invalid('trip_ids', 'one_to_ten');
  if (!ids.every((id) => typeof id === 'string' && UUID.test(id)))
    throw invalid('trip_ids', 'uuid');
  const tripIds = (ids as string[]).map((id) => id.toLowerCase());
  if (new Set(tripIds).size !== tripIds.length) throw invalid('trip_ids', 'distinct');
  return {
    mode: 'refine',
    campusId: body.campus_id.toLowerCase(),
    direction: body.direction,
    lat,
    lng,
    tripIds,
  };
}

const PIN_KEYS = new Set(['mode', 'trip_id', 'passenger_request_ids']);

export interface ParsedRefinePins {
  mode: 'refine';
  tripId: string;
  passengerRequestIds: string[];
}

/** The body of the second form (B32 part 5b): the driver's own trip and one to ten distinct pin ids; no coordinate. */
export function parseRefinePins(body: Record<string, unknown>): ParsedRefinePins {
  const unknown = Object.keys(body)
    .filter((k) => !PIN_KEYS.has(k))
    .sort()[0];
  if (unknown !== undefined) throw invalid(unknown, 'unknown_key');
  if (typeof body.trip_id !== 'string' || !UUID.test(body.trip_id))
    throw invalid('trip_id', 'uuid');
  const ids = body.passenger_request_ids;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_REFINE_TRIPS)
    throw invalid('passenger_request_ids', 'one_to_ten');
  if (!ids.every((id) => typeof id === 'string' && UUID.test(id)))
    throw invalid('passenger_request_ids', 'uuid');
  const lower = (ids as string[]).map((id) => id.toLowerCase());
  if (new Set(lower).size !== lower.length) throw invalid('passenger_request_ids', 'distinct');
  return { mode: 'refine', tripId: body.trip_id.toLowerCase(), passengerRequestIds: lower };
}
