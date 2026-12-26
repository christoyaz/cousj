// packages/test-fixtures/golden/routes.json (design 04 §3.9, 09 §4.7, 01 OQ-8): the three golden routes of the design and one snapshot route
// per campus from a seed place in its area. The file is only ever the output of tools/golden/routes.ts. Every route
// has a distance, checked within ± 10 % when a graph is built: the design's own for the three golden routes (Jounieh
// and Dora from the seed's points, since no start was recorded), and for each campus the one the graph of 26 December
// 2026 first answered (no value is invented).
import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { demoPlaces } from '../seed/seed.ts';
import { checkRoutes, ROUTES_FILE, buildRoutes, type RoutesFile } from './routes.ts';

const file = JSON.parse(read(ROUTES_FILE)) as RoutesFile;
const demo = JSON.parse(read('supabase/seed/demo.json')) as {
  campuses: Record<string, [number, number]>;
};

describe('packages/test-fixtures/golden/routes.json', () => {
  it('is exactly what the generator writes', () => {
    expect(read(ROUTES_FILE)).toBe(buildRoutes());
    expect(checkRoutes()).toEqual([]);
  });

  it('holds the three golden routes of 04 §3.9, all into CST', () => {
    const golden = file.routes.filter((r) => r.kind === 'golden');
    expect(golden.map((r) => [r.from.place, r.to.campus])).toEqual([
      ['Kaslik exit', 'CST'],
      ['Jounieh centre', 'CST'],
      ['Dora', 'CST'],
    ]);
    expect(golden[0]?.expected_km).toBe(20.3);
    // the recorded distance belongs to the design's own start point, not to the seed's point of the exit
    expect([golden[0]?.from.lon, golden[0]?.from.lat]).toEqual([35.6195, 33.979]);
    expect(golden[0]?.tolerance_pct).toBe(10);
    expect([golden[0]?.to.lon, golden[0]?.to.lat]).toEqual([35.562, 33.866]);
    // Jounieh (20.5 km) and Dora (9.4 km) were recorded by the design (research 04 §3.3) without their start points;
    // the graph of 26 Dec 2026 answered 21.7 and 9.7 km from the seed's points, both within 10 %, so the design's
    // figures are asserted from those points.
    expect(golden.map((r) => r.recorded_km)).toEqual([20.3, 20.5, 9.4]);
    expect(golden.map((r) => r.expected_km)).toEqual([20.3, 20.5, 9.4]);
    expect(golden.slice(1).map((r) => [r.from.lon, r.from.lat])).toEqual(
      ['Jounieh centre', 'Dora'].map((name) => demoPlaces().find((p) => p.name === name)?.point),
    );
  });

  it('holds exactly one snapshot route for every campus, from a seed place, with the distance the graph first answered', () => {
    const snaps = file.routes.filter((r) => r.kind === 'snapshot');
    expect(snaps.map((r) => r.to.campus).sort()).toEqual(Object.keys(demo.campuses).sort());
    const places = demoPlaces();
    for (const route of snaps) {
      const place = places.find((p) => p.name === route.from.place);
      expect(place, route.id).toBeDefined();
      expect([route.from.lon, route.from.lat]).toEqual(place?.point);
      expect([route.to.lon, route.to.lat]).toEqual(demo.campuses[route.to.campus]);
      expect(route.recorded_km, route.id).toBeNull();
      expect(route.straight_km, route.id).toBeGreaterThanOrEqual(1);
      expect(route.straight_km, route.id).toBeLessThanOrEqual(100);
    }
  });

  // The first graph installed on staging (26 Dec 2026, route-data run 51949025482): place and distance together,
  // since the nearest place at least MIN_KM away moves when places are added.
  it('pins each snapshot route to the place and distance first measured', () => {
    expect(
      file.routes
        .filter((r) => r.kind === 'snapshot')
        .map((r) => [r.to.campus, r.from.place, r.expected_km]),
    ).toEqual([
      ['CFDSS', 'Hamra', 3.8],
      ['CIS', 'Mar Mikhael', 4.2],
      ['CLN', 'Tripoli, Al Tal square', 4.4],
      ['CLS', 'Saida, Elia square', 3.2],
      ['CSH', 'Mar Mikhael', 4.8],
      ['CSM', 'Mar Mikhael', 4.6],
      ['CST', 'Dekwaneh', 7.5],
      ['CZB', 'Zahle, Boulevard', 5.4],
      ['CZB-TAA', 'Chtaura', 3.1],
    ]);
  });

  // A distance holds only between the two points it was measured between: a moved place or campus is measured again.
  it('keeps the two points each distance was measured between', () => {
    expect(
      file.routes.map(
        (r) =>
          `${r.id} ${String(r.from.lon)},${String(r.from.lat)};${String(r.to.lon)},${String(r.to.lat)}`,
      ),
    ).toEqual([
      'golden-kaslik-exit-cst 35.6195,33.979;35.562,33.866',
      'golden-jounieh-centre-cst 35.6201,33.9742;35.5635492,33.8653638',
      'golden-dora-cst 35.548,33.897;35.5635492,33.8653638',
      'snapshot-hamra-cfdss 35.482,33.8955;35.508482,33.890227',
      'snapshot-mar-mikhael-cis 35.5252,33.8969;35.5144745,33.8801981',
      'snapshot-tripoli-al-tal-square-cln 35.834,34.4367;35.830723,34.401024',
      'snapshot-saida-elia-square-cls 35.376,33.561;35.3965499,33.5707822',
      'snapshot-mar-mikhael-csh 35.5252,33.8969;35.5116344,33.8809995',
      'snapshot-mar-mikhael-csm 35.5252,33.8969;35.5120021,33.8826257',
      'snapshot-dekwaneh-cst 35.5466,33.8804;35.5635492,33.8653638',
      'snapshot-zahle-boulevard-czb 35.902,33.846;35.8838517,33.8577297',
      'snapshot-chtaura-czb-taa 35.855,33.819;35.8703168,33.7981015',
    ]);
  });

  it('keeps each regional campus route in its own region', () => {
    const from = (campus: string): string | undefined =>
      file.routes.find((r) => r.kind === 'snapshot' && r.to.campus === campus)?.from.place;
    expect(from('CLN')).toMatch(/Tripoli|Mina|Amioun|Kousba|Bahsas|Kfar Hata/u);
    expect(from('CLS')).toMatch(/Saida|Haret Saida|Bramiyeh/u);
    expect(from('CZB')).toMatch(/Zahle|Chtaura|Ksara/u);
  });

  it('has unique ids and a pointer to its design source', () => {
    const ids = file.routes.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(file.source).toMatch(/04 §3\.9/u);
  });
});
