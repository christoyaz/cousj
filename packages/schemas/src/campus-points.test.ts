// The campuses' points (02 §6.2.1; 05 M11): where each active campus is, for Home's map. PostgREST gives a
// `geography(Point)` column as hex EWKB (the form the real answer takes) or as a GeoJSON Point; both are read, and
// a list with one bad row is null as a whole, so the map never shows part of the list as if it were all of it.
import { describe, expect, it } from 'vitest';
import { parseCampusPoints } from './campus-points.ts';

const CST_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const CSH_ID = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
// Point(35.5632 33.8653) as PostGIS writes it: little endian, SRID 4326 flag (0x20000000), then x = lng, y = lat.
const EWKB_LE = '0101000020E6100000B98D06F016C84140499D8026C2EE4040';
const EWKB_BE = '0020000001000010e64041c816f0068db94040eec226809d49';
const WKB_LE = '0101000000b98d06f016c84140499d8026c2ee4040';

const row = { id: CST_ID, code: 'CST', short_name: 'CST Mar Roukoz', location: EWKB_LE };
const CST_AT = { lat: 33.8653, lng: 35.5632 };

describe('parseCampusPoints', () => {
  it('reads the point of a hex EWKB location, little or big endian, with or without the SRID', () => {
    for (const location of [EWKB_LE, EWKB_BE, WKB_LE]) {
      expect(parseCampusPoints([{ ...row, location }])).toEqual([
        { id: CST_ID, code: 'CST', shortName: 'CST Mar Roukoz', at: CST_AT },
      ]);
    }
  });

  it('reads a GeoJSON Point (longitude first), in the given order', () => {
    const csh = {
      id: CSH_ID,
      code: 'CSH',
      short_name: 'CSH',
      location: { type: 'Point', coordinates: [35.5, 33.9] },
    };
    expect(parseCampusPoints([row, csh])?.map((p) => [p.code, p.at])).toEqual([
      ['CST', CST_AT],
      ['CSH', { lat: 33.9, lng: 35.5 }],
    ]);
    expect(parseCampusPoints([])).toEqual([]);
  });

  it('keeps only the id, code, short name and point', () => {
    const [point] = parseCampusPoints([{ ...row, address: 'Mkalles', geofence: null }]) ?? [];
    expect(Object.keys(point ?? {}).sort()).toEqual(['at', 'code', 'id', 'shortName']);
  });

  it('is null when any row is malformed, or the point is not a valid place', () => {
    const lineString = '0102000020E610000000000000';
    for (const bad of [
      null,
      {},
      [{ ...row, id: 'cst' }],
      [{ ...row, code: 'cst' }],
      [{ ...row, short_name: '' }],
      [{ ...row, location: null }],
      [{ ...row, location: 'POINT(35.5 33.8)' }],
      [{ ...row, location: EWKB_LE.slice(0, 40) }],
      [{ ...row, location: `${EWKB_LE}00` }],
      [{ ...row, location: lineString }],
      [{ ...row, location: { type: 'Point', coordinates: [35.5] } }],
      [{ ...row, location: { type: 'Point', coordinates: [35.5, 'x'] } }],
      [{ ...row, location: { type: 'Point', coordinates: [35.5, 95] } }],
      [{ ...row, location: { type: 'Point', coordinates: [200, 33] } }],
      [{ ...row, location: { type: 'LineString', coordinates: [[1, 2]] } }],
      [row, null],
    ]) {
      expect(parseCampusPoints(bad)).toBeNull();
    }
  });
});
