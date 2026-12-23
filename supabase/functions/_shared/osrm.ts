// The OSRM client of trip-quote (B15 part 3d; 04 §3.1, §3.3.2): `nearest` for the snap check and `route` for the
// legs and the line, through @cousj/net's safeFetch (08 §15.5) to the one origin OSRM_URL names (the private
// Docker network). Each call has a 2 s budget and one retry (04 §3.1). A fault says only what kind it was: never
// the URL, whose path holds the coordinates (04 §3.1, PV-2), so nothing a caller logs can leak a point.
import { SafeFetchError, safeFetch } from '../../../packages/net/src/index.ts';
import type { LngLat } from './geo.ts';

export class OsrmError extends Error {
  /** `unavailable`: OSRM did not answer usefully (try the fallback); `no_route`: it answered that no road fits. */
  readonly kind: 'unavailable' | 'no_route';
  constructor(kind: 'unavailable' | 'no_route') {
    super(`osrm: ${kind}`);
    this.name = 'OsrmError';
    this.kind = kind;
  }
}

export interface OsrmRoute {
  distanceM: number;
  durationS: number;
  legs: { distanceM: number; durationS: number }[];
  line: LngLat[];
}

export interface Osrm {
  /** The distance in metres from the point to the road OSRM snaps it to. */
  nearest(point: LngLat): Promise<number>;
  /** The driving route through the points, in order. */
  route(points: LngLat[]): Promise<OsrmRoute>;
}

/**
 * The pin check's calls (B15 pin mode; 04 §3.3.1 `pin`): `snap` says where OSRM puts the point and how far it moved;
 * `drive` asks for one route without its geometry (the distance and the time only).
 */
export interface OsrmPin {
  snap(point: LngLat): Promise<{ distanceM: number; point: LngLat }>;
  drive(points: LngLat[]): Promise<{ distanceM: number; durationS: number }>;
}

/** eta-live's call (B38b; 04 §5.6 step 2): the time and length of each leg through the points, with no geometry. */
export interface OsrmLegs {
  legs(points: LngLat[]): Promise<{ distanceM: number; durationS: number }[]>;
}

/**
 * trip-quote's refine call (B30 part 1b; 04 §2.3): one `/table` from the first point to every other (`from_first`) or
 * from every other to the first (`to_first`), as the drive time and length of each of the others, null where OSRM has
 * no route (that cell's candidate drops out). Any other fault is `unavailable`.
 */
export type OsrmCell = { durationS: number; distanceM: number } | null;
export interface OsrmTable {
  table(points: LngLat[], direction: 'from_first' | 'to_first'): Promise<OsrmCell[]>;
}

export interface OsrmOptions {
  /** OSRM's origin, e.g. `http://osrm:5000`; unset means OSRM is not deployed, so every call is `unavailable`. */
  url: string | undefined;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

const NO_ROUTE = new Set(['NoRoute', 'NoSegment', 'NoMatch']);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const coords = (points: LngLat[]): string =>
  points.map(([lng, lat]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(';');

function isLngLat(v: unknown): v is LngLat {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    Math.abs(v[0]) <= 180 &&
    Math.abs(v[1]) <= 90
  );
}

export function osrmClient(options: OsrmOptions): Osrm & OsrmPin & OsrmLegs & OsrmTable {
  let origin: string | undefined;
  try {
    origin = options.url ? new URL(options.url).origin : undefined;
  } catch {
    origin = undefined;
  }

  async function get(path: string): Promise<Record<string, unknown>> {
    if (origin === undefined) throw new OsrmError('unavailable');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await safeFetch(`${origin}${path}`, {
          allow: [origin],
          timeoutMs: options.timeoutMs ?? 2_000,
          ...(options.fetch ? { fetch: options.fetch } : {}),
        });
        const body = response.json();
        if (typeof body !== 'object' || body === null) throw new OsrmError('unavailable');
        const code = (body as Record<string, unknown>).code;
        if (typeof code === 'string' && NO_ROUTE.has(code)) throw new OsrmError('no_route');
        if (response.status !== 200 || code !== 'Ok') throw new OsrmError('unavailable');
        return body as Record<string, unknown>;
      } catch (error) {
        if (error instanceof OsrmError && error.kind === 'no_route') throw error;
        if (!(error instanceof OsrmError) && !(error instanceof SafeFetchError)) throw error;
      }
    }
    throw new OsrmError('unavailable');
  }

  return {
    async nearest(point) {
      const body = await get(`/nearest/v1/driving/${coords([point])}?number=1`);
      const first = (body.waypoints as unknown[] | undefined)?.[0] as
        Record<string, unknown> | undefined;
      if (!first || !finite(first.distance)) throw new OsrmError('unavailable');
      return first.distance;
    },
    async snap(point) {
      const body = await get(`/nearest/v1/driving/${coords([point])}?number=1`);
      const first = (body.waypoints as unknown[] | undefined)?.[0] as
        Record<string, unknown> | undefined;
      if (!first || !finite(first.distance) || !isLngLat(first.location)) {
        throw new OsrmError('unavailable');
      }
      return { distanceM: first.distance, point: [first.location[0], first.location[1]] };
    },
    async drive(points) {
      const body = await get(
        `/route/v1/driving/${coords(points)}?overview=false&steps=false&annotations=false`,
      );
      const route = (body.routes as unknown[] | undefined)?.[0] as
        Record<string, unknown> | undefined;
      if (!route || !finite(route.distance) || !finite(route.duration)) {
        throw new OsrmError('unavailable');
      }
      return { distanceM: Math.round(route.distance), durationS: Math.ceil(route.duration) };
    },
    async legs(points) {
      if (points.length < 2) throw new OsrmError('unavailable');
      const body = await get(
        `/route/v1/driving/${coords(points)}?overview=false&steps=false&annotations=false`,
      );
      const route = (body.routes as unknown[] | undefined)?.[0] as
        Record<string, unknown> | undefined;
      const legs = route?.legs as Record<string, unknown>[] | undefined;
      if (
        !Array.isArray(legs) ||
        legs.length !== points.length - 1 ||
        !legs.every(
          (leg) =>
            typeof leg === 'object' && leg !== null && finite(leg.distance) && finite(leg.duration),
        )
      ) {
        throw new OsrmError('unavailable');
      }
      return legs.map((leg) => ({
        distanceM: Math.round(leg.distance as number),
        durationS: Math.ceil(leg.duration as number),
      }));
    },
    async table(points, direction) {
      if (points.length < 2) throw new OsrmError('unavailable');
      const side = direction === 'from_first' ? 'sources=0' : 'destinations=0';
      const body = await get(
        `/table/v1/driving/${coords(points)}?${side}&annotations=duration,distance`,
      );
      const durations = body.durations;
      const distances = body.distances;
      // from_first: one row of n cells; to_first: n rows of one cell (the first point is its own 0)
      const cells = (matrix: unknown): (number | null)[] | null => {
        if (!Array.isArray(matrix)) return null;
        const flat: unknown[] =
          direction === 'from_first'
            ? matrix.length === 1 && Array.isArray(matrix[0])
              ? (matrix[0] as unknown[])
              : []
            : matrix.map((row) => (Array.isArray(row) && row.length === 1 ? row[0] : undefined));
        if (flat.length !== points.length) return null;
        if (!flat.every((v) => v === null || finite(v))) return null;
        return flat.slice(1) as (number | null)[];
      };
      const d = cells(durations);
      const m = cells(distances);
      if (d === null || m === null) throw new OsrmError('unavailable');
      return d.map((seconds, i) => {
        const metres = m[i];
        return seconds === null || metres === null || metres === undefined
          ? null
          : { durationS: Math.ceil(seconds), distanceM: Math.round(metres) };
      });
    },
    async route(points) {
      const body = await get(
        `/route/v1/driving/${coords(points)}?overview=full&geometries=geojson&steps=false&annotations=false`,
      );
      const route = (body.routes as unknown[] | undefined)?.[0] as
        Record<string, unknown> | undefined;
      const geometry = route?.geometry as Record<string, unknown> | undefined;
      const legs = route?.legs as Record<string, unknown>[] | undefined;
      const line = geometry?.coordinates;
      if (
        !route ||
        !finite(route.distance) ||
        !finite(route.duration) ||
        !Array.isArray(legs) ||
        legs.length !== points.length - 1 ||
        !legs.every((leg) => finite(leg.distance) && finite(leg.duration)) ||
        geometry?.type !== 'LineString' ||
        !Array.isArray(line) ||
        line.length < 2 ||
        !line.every(isLngLat)
      ) {
        throw new OsrmError('unavailable');
      }
      return {
        distanceM: Math.round(route.distance),
        durationS: Math.ceil(route.duration),
        legs: legs.map((leg) => ({
          distanceM: Math.round(leg.distance as number),
          durationS: Math.ceil(leg.duration as number),
        })),
        line: line as LngLat[],
      };
    },
  };
}
