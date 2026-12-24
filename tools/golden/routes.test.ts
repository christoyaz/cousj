// golden/routes.json (design 04 §3.9, 09 §9.4, 01 OQ-8): the three golden routes of the design and one snapshot route
// per campus from a seed place in its area. The file is only ever the output of tools/golden/routes.ts. A distance is
// written only where the design recorded one (Kaslik exit → CST, 20.3 km); the others stay empty until the route
// graph first answers them, and are then checked within ± 10 % (no value is invented).
import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { demoPlaces } from '../seed/seed.ts';
import { checkRoutes, ROUTES_FILE, buildRoutes, type RoutesFile } from './routes.ts';

const file = JSON.parse(read(ROUTES_FILE)) as RoutesFile;
const demo = JSON.parse(read('supabase/seed/demo.json')) as {
  campuses: Record<string, [number, number]>;
};

describe('golden/routes.json', () => {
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
    expect(golden[1]?.expected_km).toBeNull();
    expect(golden[2]?.expected_km).toBeNull();
  });

  it('holds exactly one snapshot route for every campus, from a seed place, with no distance invented', () => {
    const snaps = file.routes.filter((r) => r.kind === 'snapshot');
    expect(snaps.map((r) => r.to.campus).sort()).toEqual(Object.keys(demo.campuses).sort());
    const places = demoPlaces();
    for (const route of snaps) {
      const place = places.find((p) => p.name === route.from.place);
      expect(place, route.id).toBeDefined();
      expect([route.from.lon, route.from.lat]).toEqual(place?.point);
      expect([route.to.lon, route.to.lat]).toEqual(demo.campuses[route.to.campus]);
      expect(route.expected_km, route.id).toBeNull();
      expect(route.straight_km, route.id).toBeGreaterThanOrEqual(1);
      expect(route.straight_km, route.id).toBeLessThanOrEqual(100);
    }
  });

  it('keeps each regional campus route in its own region', () => {
    const from = (campus: string): string | undefined =>
      file.routes.find((r) => r.kind === 'snapshot' && r.to.campus === campus)?.from.place;
    expect(from('CLN')).toMatch(/Tripoli|Koura|Amioun|Kousba|Bahsas|Kfar Hata/u);
    expect(from('CLS')).toMatch(/Saida|Haret Saida/u);
    expect(from('CZB')).toMatch(/Zahle|Chtaura/u);
  });

  it('has unique ids and a pointer to its design source', () => {
    const ids = file.routes.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(file.source).toMatch(/04 §3\.9/u);
  });
});
