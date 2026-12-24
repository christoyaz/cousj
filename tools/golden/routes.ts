// The golden routes (design 04 §3.9, 09 §4.7, 01 OQ-8): packages/test-fixtures/golden/routes.json holds the three golden routes of the design
// (Kaslik exit, Jounieh centre and Dora, each into CST) and one snapshot route per campus, from the nearest seed place at least
// MIN_KM away in a straight line. The file is only ever this output (the tools test regenerates it and compares). A
// distance is asserted (`expected_km`) only where the design recorded the distance together with its start and end
// points (Kaslik exit → CST, 20.3 km). The design also recorded Jounieh → CST at 20.5 km and Dora → CST at 9.4 km
// (research 04 §3.3), but not their start points, so those two figures are carried as `recorded_km` (information) and
// asserted only once the route graph first answers them from the start written here. Every snapshot route has
// `expected_km: null` until the graph first answers it, when its distance is recorded and checked within the
// tolerance afterwards: no value is invented. The step that records them must also fix the start place it measured
// from, since a snapshot start is the nearest place at least MIN_KM away and moves when places are added. Reads the seed's places and campus points, so a place or a campus
// that moves moves its route.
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
  // Start points not recorded: the seed's own points are used. tools/osrm/check.ts uses a wider band for Dora and
  // another start (35.5575,33.8975), 879 m from the seed's Dora (35.548,33.897); align them when Dora is answered.
  { place: 'Jounieh centre', expectedKm: null, recordedKm: 20.5 },
  { place: 'Dora', expectedKm: null, recordedKm: 9.4 },
];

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
    if (nearest === undefined) throw new Error(`golden routes: no place near ${campus}`);
    routes.push(route('snapshot', nearest.name, campus, null));
  }
  const file: RoutesFile = {
    $comment:
      'Generated by node tools/golden/routes.ts; never edited by hand. expected_km is written only where the design recorded a distance with its start and end points (Kaslik exit to CST); recorded_km carries the recorded figure of the design and is asserted only where expected_km is set (Jounieh and Dora were recorded without a start point); the snapshot distances are set when the route graph first answers them and are checked within tolerance_pct afterwards.',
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
