// The reference places of the demo seed (design 02 §14.4: about 50 public places; B23). Public places only: a town
// centre, a square, a motorway exit, a neighbourhood: never a home, never a campus gate. Their points come from the
// OpenStreetMap data (ODbL), and the file says so (the licence line the design asks of every outside source).
import { describe, expect, it } from 'vitest';
import { read } from '../checks/lib/repo.ts';
import { demoPlaces, placesSql } from './seed.ts';

interface RefPlace {
  name: string;
  kind: string;
  locality: string;
  district: string;
  lon: number;
  lat: number;
}
interface RefFile {
  source: { licence: string; attribution: string; origin: string; fetched: string };
  places: RefPlace[];
}
const ref = JSON.parse(read('supabase/seed/demo-places.json')) as RefFile;
const demo = JSON.parse(read('supabase/seed/demo.json')) as {
  campuses: Record<string, [number, number]>;
  points: Record<string, [number, number]>;
  places: { name: string }[];
};

/** Distance in km between two lon/lat points (haversine). */
function km(a: [number, number], b: [number, number]): number {
  const rad = (d: number): number => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b[1] - a[1]) / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const all = (): { name: string; district: string; point: [number, number] }[] =>
  demoPlaces().map((p) => ({ name: p.name, district: p.district, point: p.point }));

describe('the reference places (02 §14.4)', () => {
  it('names its source and its licence', () => {
    expect(ref.source.licence).toMatch(/ODbL-1\.0/u);
    expect(ref.source.attribution).toMatch(/OpenStreetMap contributors/u);
    expect(ref.source.origin).toMatch(/^https:\/\//u);
    expect(ref.source.fetched).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
  });

  it('brings the seed to about fifty places, none of them twice', () => {
    const names = demoPlaces().map((p) => p.name.toLowerCase());
    expect(names.length).toBeGreaterThanOrEqual(50);
    expect(names.length).toBeLessThanOrEqual(60);
    expect(new Set(names).size).toBe(names.length);
    for (const added of ref.places)
      expect(demo.places.map((p) => p.name)).not.toContain(added.name);
  });

  it('puts each one on its own point, inside Lebanon, and keeps the demo points as they were', () => {
    for (const place of ref.places) {
      expect(place.lon, place.name).toBeGreaterThan(35.1);
      expect(place.lon, place.name).toBeLessThan(36.63);
      expect(place.lat, place.name).toBeGreaterThan(33.05);
      expect(place.lat, place.name).toBeLessThan(34.7);
      const placed = demoPlaces().find((p) => p.name === place.name);
      expect(placed?.point, place.name).toEqual([place.lon, place.lat]);
    }
    for (const [name, point] of Object.entries(demo.points))
      expect(demoPlaces().find((p) => p.name === name)?.point).toEqual(point);
  });

  it('is within 100 km of a campus and at least 150 m from every campus point (not a gate)', () => {
    const campuses = Object.values(demo.campuses);
    for (const place of all()) {
      const near = Math.min(...campuses.map((c) => km(place.point, c)));
      expect(near, place.name).toBeLessThanOrEqual(100);
      expect(near, place.name).toBeGreaterThanOrEqual(0.15);
    }
  });

  it('gives each regional campus about three places in its area (02 §14.4)', () => {
    const area = (code: string, district: string[], radiusKm: number): number =>
      all().filter(
        (p) =>
          district.includes(p.district) &&
          km(p.point, demo.campuses[code] as [number, number]) <= radiusKm,
      ).length;
    expect(area('CLN', ['Tripoli', 'Koura'], 25)).toBeGreaterThanOrEqual(6);
    expect(area('CLS', ['Saida'], 15)).toBeGreaterThanOrEqual(3);
    expect(area('CZB', ['Zahle'], 15)).toBeGreaterThanOrEqual(3);
  });

  it('lies inside the rough box of its district (catches a gross error: a point in the wrong region or a swapped coordinate)', () => {
    // [west, south, east, north] in degrees: generous boxes, enough to catch a swapped or mistyped coordinate.
    const box: Record<string, [number, number, number, number]> = {
      Beirut: [35.45, 33.85, 35.55, 33.93],
      Metn: [35.5, 33.82, 35.75, 33.97],
      Kesrouan: [35.55, 33.93, 35.8, 34.1],
      Baabda: [35.48, 33.7, 35.78, 33.9],
      Koura: [35.65, 34.2, 35.95, 34.4],
      Tripoli: [35.75, 34.38, 35.9, 34.5],
      Saida: [35.3, 33.45, 35.5, 33.65],
      Zahle: [35.8, 33.75, 36.0, 33.95],
    };
    for (const place of all()) {
      const b = box[place.district];
      expect(b, place.name).toBeDefined();
      const [w, s, e, n] = b ?? [0, 0, 0, 0];
      expect(place.point[0], `${place.name} lon`).toBeGreaterThanOrEqual(w);
      expect(place.point[0], `${place.name} lon`).toBeLessThanOrEqual(e);
      expect(place.point[1], `${place.name} lat`).toBeGreaterThanOrEqual(s);
      expect(place.point[1], `${place.name} lat`).toBeLessThanOrEqual(n);
    }
  });

  it('keeps each place a kind, a district and a locality the table accepts', () => {
    const kinds = ['landmark', 'highway_exit', 'meeting_point'];
    const districts = [
      'Beirut',
      'Metn',
      'Kesrouan',
      'Baabda',
      'Koura',
      'Tripoli',
      'Saida',
      'Zahle',
    ];
    for (const place of ref.places) {
      expect(kinds, place.name).toContain(place.kind);
      expect(districts, place.name).toContain(place.district);
      expect(place.locality.length, place.name).toBeGreaterThan(0);
      expect(place.name.length, place.name).toBeLessThanOrEqual(120);
    }
  });

  it('loads them through the same insert as the others, and holds nothing private', () => {
    const sql = placesSql();
    for (const place of ref.places)
      expect(sql, place.name).toContain(`'${place.name.replaceAll("'", "''")}'`);
    expect(sql).not.toMatch(/\+?\d[\d ]{8,}\d/u);
    expect(sql).not.toMatch(/@/u);
  });
});
