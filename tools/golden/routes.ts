// The golden routes (design 04 §3.9, 09 §4.7, 01 OQ-8): packages/test-fixtures/golden/routes.json holds the three golden routes of the design
// (Kaslik exit, Jounieh centre and Dora, each into CST) and one snapshot route per campus, from the nearest seed place at least
// MIN_KM away in a straight line. The file is only ever this output (the tools test regenerates it and compares). A
// distance in `expected_km` is asserted by tools/osrm/check.ts when a graph is built. Kaslik exit → CST (20.3 km) was
// recorded by the design with its start and end points. The design recorded Jounieh → CST (20.5 km) and Dora → CST
// (9.4 km) without start points (research 04 §3.3); the graph of 26 December 2026 answered 21.7 and 9.7 km from the
// seed's points, within the tolerance, so those points are written here and the design's figures asserted. A snapshot
// distance is the one that graph first answered (route-data run 51949025482), recorded with its start place, since
// the nearest place moves when places are added. A campus not listed yet gets the nearest place and `null`: no value
// is invented. Reads the seed's places and campus points, so a place or a campus that moves moves its route.
// Usage: node tools/golden/routes.ts           (writes the routes file)
//        node tools/golden/routes.ts --check   (fails if the file is missing or differs)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { repoRoot } from '../checks/lib/repo.ts';
import { demoPlaces, haversineM } from '../seed/seed.ts';

export const ROUTES_FILE = 'packages/test-fixtures/golden/routes.json';
/** A snapshot route starts at least this far (straight line) from its campus, so the route is a real drive. */
export const MIN_KM = 2;
/** The tolerance of 09 §4.7: a recorded distance must hold within 10 %. */
export const TOLERANCE_PCT = 10;
const GOLDEN: readonly {
  place: string;
  expectedKm: number | null;
  recordedKm: number | null;
  point?: Point;
  end?: Point;
}[] = [
  // The recorded 20.3 km was measured between the design's own points (35.6195,33.9790 and 35.5620,33.8660, 04
  // §3.9, research 11 round 2; the same pair as tools/osrm/check.ts), not between the seed's points, so the route
  // runs between them.
  {
    place: 'Kaslik exit',
    expectedKm: 20.3,
    recordedKm: 20.3,
    point: [35.6195, 33.979],
    end: [35.562, 33.866],
  },
  // Start points not recorded by the design: the seed's own points, measured 21.7 and 9.7 km on 26 December 2026.
  // tools/osrm/check.ts also holds a Dora band from another start (35.5575,33.8975), which answered 9.7 km too.
  { place: 'Jounieh centre', expectedKm: 20.5, recordedKm: 20.5 },
  { place: 'Dora', expectedKm: 9.4, recordedKm: 9.4 },
];

/** Each campus's snapshot route as the first installed graph answered it (26 December 2026). */
const SNAPSHOTS: Partial<Record<string, { place: string; expectedKm: number }>> = {
  CFDSS: { place: 'Hamra', expectedKm: 3.8 },
  CIS: { place: 'Mar Mikhael', expectedKm: 4.2 },
  CLN: { place: 'Tripoli, Al Tal square', expectedKm: 4.4 },
  CLS: { place: 'Saida, Elia square', expectedKm: 3.2 },
  CSH: { place: 'Mar Mikhael', expectedKm: 4.8 },
  CSM: { place: 'Mar Mikhael', expectedKm: 4.6 },
  CST: { place: 'Dekwaneh', expectedKm: 7.5 },
  CZB: { place: 'Zahle, Boulevard', expectedKm: 5.4 },
  'CZB-TAA': { place: 'Chtaura', expectedKm: 3.1 },
};

type Point = [number, number];
export interface RouteEnd {
  lon: number;
  lat: number;
}
export interface Route {
  id: string;
  kind: 'golden' | 'snapshot';
  direction: 'to_campus';
  from: RouteEnd & { place: string };
  to: RouteEnd & { campus: string };
  straight_km: number;
  /** Asserted within tolerance_pct; null until a distance with its own start and end points exists. */
  expected_km: number | null;
  /** The distance the design recorded; asserted only where expected_km is set (start and end recorded), else information. */
  recorded_km: number | null;
  tolerance_pct: number;
}
export interface RoutesFile {
  $comment: string;
  source: string;
  routes: Route[];
}

const km1 = (metres: number): number => Math.round(metres / 100) / 10;

function campusPoints(): Record<string, Point> {
  const demo = JSON.parse(readFileSync(join(repoRoot, 'supabase/seed/demo.json'), 'utf8')) as {
    campuses: Record<string, Point>;
  };
  return demo.campuses;
}

/** The routes file, as the bytes written. */
export function buildRoutes(): string {
  const places = demoPlaces();
  const campuses = campusPoints();
  const route = (
    kind: Route['kind'],
    placeName: string,
    campus: string,
    expectedKm: number | null,
    start?: Point,
    end?: Point,
    recordedKm: number | null = null,
  ): Route => {
    const place = places.find((p) => p.name === placeName);
    const to = end ?? campuses[campus];
    const from = start ?? place?.point;
    if (place === undefined || from === undefined || to === undefined)
      throw new Error(`golden routes: no place ${placeName} or no campus ${campus}`);
    const slug = placeName
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/gu, '-')
      .replace(/^-|-$/gu, '');
    return {
      id: `${kind}-${slug}-${campus.toLowerCase()}`,
      kind,
      direction: 'to_campus',
      from: { place: placeName, lon: from[0], lat: from[1] },
      to: { campus, lon: to[0], lat: to[1] },
      straight_km: km1(haversineM(from, to)),
      expected_km: expectedKm,
      recorded_km: recordedKm,
      tolerance_pct: TOLERANCE_PCT,
    };
  };
  const routes: Route[] = GOLDEN.map((g) =>
    route('golden', g.place, 'CST', g.expectedKm, g.point, g.end, g.recordedKm),
  );
  for (const campus of Object.keys(campuses).sort()) {
    const to = campuses[campus] as Point;
    const nearest = places
      .map((p) => ({ name: p.name, m: haversineM(p.point, to) }))
      .filter((p) => p.m >= MIN_KM * 1000)
      .sort((a, b) => a.m - b.m || a.name.localeCompare(b.name))[0];
    const recorded = SNAPSHOTS[campus];
    const start = recorded?.place ?? nearest?.name;
    if (start === undefined) throw new Error(`golden routes: no place near ${campus}`);
    routes.push(route('snapshot', start, campus, recorded?.expectedKm ?? null));
  }
  const file: RoutesFile = {
    $comment:
      'Generated by node tools/golden/routes.ts; never edited by hand. A graph build fails when a route is not within tolerance_pct of its expected_km. recorded_km carries the recorded figure of the design (Jounieh and Dora were recorded without a start point; theirs is taken from the seed). The snapshot distances are the ones the route graph of 26 December 2026 first answered.',
    source:
      'Design 04 §3.9 (golden routes), 09 §4.7, 01 OQ-8; places from supabase/seed; map data © OpenStreetMap contributors (ODbL-1.0)',
    routes,
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** Problems of the committed file (empty when it is exactly the generator's output). */
export function checkRoutes(): string[] {
  let current: string;
  try {
    current = readFileSync(join(repoRoot, ROUTES_FILE), 'utf8');
  } catch {
    return [`${ROUTES_FILE} is missing: run node tools/golden/routes.ts`];
  }
  return current === buildRoutes()
    ? []
    : [`${ROUTES_FILE} differs: run node tools/golden/routes.ts`];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const problems = checkRoutes();
    if (problems.length > 0) {
      console.error(problems.join('\n'));
      process.exit(1);
    }
    console.log('golden routes: up to date');
  } else {
    writeFileSync(join(repoRoot, ROUTES_FILE), buildRoutes());
    console.log(`wrote ${ROUTES_FILE}`);
  }
}
