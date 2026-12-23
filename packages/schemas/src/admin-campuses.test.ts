// admin_list_campuses, admin_upsert_campus, admin_list_places, admin_upsert_place and admin_set_place_active answers
// (C07; 06 §9.7). The console draws what is parsed here, so a malformed answer is null (a fault, never a half-drawn
// page), and a key the page does not name is dropped. The coordinates stay GeoJSON, as the server sends them.
import { describe, expect, it } from 'vitest';
import { parseAdminCampuses, parseAdminPlaces, parseCampus, parsePlace } from './admin-campuses.ts';

const CAMPUS = '00000000-0000-4000-8000-0000000000c1';
const PLACE = '00000000-0000-4000-8000-0000000000d1';
const AT = '2026-12-22T08:00:00.123456+00:00';

const campus = {
  id: CAMPUS,
  code: 'CST',
  name: 'Science and Technology Campus',
  short_name: 'CST Mar Roukoz',
  aliases: ['CSS'],
  address: 'Mar Roukoz, Dekwaneh',
  location: { type: 'Point', coordinates: [35.55, 33.88] },
  geofence: {
    type: 'Polygon',
    coordinates: [
      [
        [35.549, 33.879],
        [35.551, 33.879],
        [35.551, 33.881],
        [35.549, 33.879],
      ],
    ],
  },
  geofence_kind: 'outline',
  active: true,
  sort: 3,
  updated_at: AT,
};
const counts = { trips_next_7d: 4, active_series: 2, open_pins: 1, active_gates: 0 };
const place = {
  id: PLACE,
  name: 'Main gate',
  kind: 'campus_gate',
  locality: 'Mar Roukoz',
  district: 'Metn',
  location: { type: 'Point', coordinates: [35.5502, 33.8801] },
  campus_id: CAMPUS,
  campus_code: 'CST',
  active: true,
  updated_at: AT,
};

describe('parseAdminCampuses', () => {
  it('reads every campus with its counts and keeps the GeoJSON as sent', () => {
    const rows = parseAdminCampuses([{ ...campus, ...counts }]);
    expect(rows).toEqual([{ ...campus, ...counts }]);
  });

  it('reads a campus without an outline: geofence null, kind fallback', () => {
    const open = { ...campus, ...counts, geofence: null, geofence_kind: 'fallback' };
    expect(parseAdminCampuses([open])?.[0]).toMatchObject({
      geofence: null,
      geofence_kind: 'fallback',
    });
  });

  it('reads an empty list', () => {
    expect(parseAdminCampuses([])).toEqual([]);
  });

  it('drops a key it does not name', () => {
    const rows = parseAdminCampuses([{ ...campus, ...counts, user_email: 'x@example.test' }]);
    expect(rows?.[0]).not.toHaveProperty('user_email');
  });

  it.each([
    ['a count missing', { ...campus, trips_next_7d: 1 }],
    ['a count that is not a whole number', { ...campus, ...counts, open_pins: 1.5 }],
    ['a negative count', { ...campus, ...counts, active_series: -1 }],
    [
      'a point with one coordinate',
      { ...campus, ...counts, location: { type: 'Point', coordinates: [35.5] } },
    ],
    [
      'a location that is not a point',
      { ...campus, ...counts, location: { type: 'Polygon', coordinates: [] } },
    ],
    [
      'an outline that is not a polygon',
      { ...campus, ...counts, geofence: { type: 'Point', coordinates: [1, 2] } },
    ],
    ['an unknown geofence kind', { ...campus, ...counts, geofence_kind: 'circle' }],
    ['an id that is not a uuid', { ...campus, ...counts, id: 'CST' }],
    ['an updated_at that is not an instant', { ...campus, ...counts, updated_at: 'yesterday' }],
    ['an alias that is not text', { ...campus, ...counts, aliases: [1] }],
    ['a code that is not text', { ...campus, ...counts, code: 3 }],
    ['a sort that is not a whole number', { ...campus, ...counts, sort: 'first' }],
    ['a sort with a fraction', { ...campus, ...counts, sort: 1.5 }],
    ['an active_gates count that is text', { ...campus, ...counts, active_gates: '2' }],
    ['a geofence that is missing', { ...campus, ...counts, geofence: undefined }],
  ])('is null for %s', (_name, row) => {
    expect(parseAdminCampuses([row])).toBeNull();
  });

  it.each([
    ['an object', {}],
    ['null', null],
    ['text', 'campuses'],
  ])('is null for %s', (_n, answer) => {
    expect(parseAdminCampuses(answer)).toBeNull();
  });
});

describe('parseCampus (the save answer: the same row, no counts)', () => {
  it('reads the saved campus', () => {
    expect(parseCampus(campus)).toEqual(campus);
  });

  it('is null when a field is missing or the answer is not an object', () => {
    expect(parseCampus({ ...campus, updated_at: undefined })).toBeNull();
    expect(parseCampus([campus])).toBeNull();
    expect(parseCampus(null)).toBeNull();
  });
});

describe('parseAdminPlaces', () => {
  it('reads every place', () => {
    expect(parseAdminPlaces([place])).toEqual([place]);
  });

  it('reads a place that belongs to no campus (a landmark)', () => {
    const landmark = { ...place, kind: 'landmark', campus_id: null, campus_code: null };
    expect(parseAdminPlaces([landmark])?.[0]).toMatchObject({ campus_id: null, campus_code: null });
  });

  it('keeps a kind this build does not know as text', () => {
    expect(parseAdminPlaces([{ ...place, kind: 'bus_stop' }])?.[0]?.kind).toBe('bus_stop');
  });

  it.each([
    ['an active flag that is text', { ...place, active: 'yes' }],
    ['a point without coordinates', { ...place, location: { type: 'Point' } }],
    ['a campus id that is not a uuid', { ...place, campus_id: 'CST' }],
    ['a missing name', { ...place, name: undefined }],
    ['an updated_at that is not an instant', { ...place, updated_at: 'yesterday' }],
    ['a district that is not text', { ...place, district: 4 }],
  ])('is null for %s', (_name, row) => {
    expect(parseAdminPlaces([row])).toBeNull();
  });

  it('is null when the answer is not a list', () => {
    expect(parseAdminPlaces({ places: [place] })).toBeNull();
  });
});

describe('parsePlace (the save and the open or close answer)', () => {
  it('reads the place', () => {
    expect(parsePlace(place)).toEqual(place);
  });

  it('is null for a list or a half row', () => {
    expect(parsePlace([place])).toBeNull();
    expect(parsePlace({ id: PLACE })).toBeNull();
  });
});
