// The C07 edit form's draft (design 06 §9.7): the field rules the server checks, checked before a save; only the
// keys that changed are sent (the points come back at 5 decimals, so an untouched one is never re-sent); "use a
// circle" saves a null outline; and a move of more than 500 m is noticed, since it needs the typed word MOVE.
import { describe, expect, it } from 'vitest';
import type { CampusRow } from '@cousj/api-client';
import {
  campusChanges,
  checkDraft,
  draftOf,
  emptyDraft,
  movedMetres,
  outlineOf,
  type CampusDraft,
} from './draft';

const OUTLINE = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [35.55, 33.85],
      [35.57, 33.85],
      [35.57, 33.87],
      [35.55, 33.85],
    ] as [number, number][],
  ],
};

const row: CampusRow = {
  id: '00000000-0000-4000-8000-0000000000c1',
  code: 'CST',
  name: 'Science and Technology Campus',
  short_name: 'CST Mar Roukoz',
  aliases: ['CSTM', 'Mkalles'],
  address: 'Mar Roukoz',
  location: { type: 'Point', coordinates: [35.56, 33.86] },
  geofence: OUTLINE,
  geofence_kind: 'outline',
  active: true,
  sort: 1,
  updated_at: '2026-12-17T08:00:00+00:00',
  trips_next_7d: 0,
  active_series: 0,
  open_pins: 0,
  active_gates: 0,
};

const edit = (over: Partial<CampusDraft>): CampusDraft => ({ ...draftOf(row), ...over });

const valid = (): CampusDraft => ({
  ...emptyDraft(),
  code: 'CZB-TAA',
  name: 'Taanayel campus',
  shortName: 'Taanayel',
  address: 'Taanayel',
  latitude: '33.8',
  longitude: '35.86',
});

describe('outline vertices off the globe', () => {
  it.each([
    [35.55, 3385],
    [3555, 33.85],
    [35.55, -91],
  ])('refuses %s, %s', (x, y) => {
    const ring = [
      [x, y],
      [35.57, 33.85],
      [35.57, 33.87],
      [x, y],
    ];
    expect(outlineOf(JSON.stringify({ type: 'Polygon', coordinates: [ring] }))).toBeUndefined();
  });
});

describe('campusChanges', () => {
  it('is empty for an untouched draft', () => {
    expect(campusChanges(row, draftOf(row))).toEqual({});
  });

  it('sends only the changed keys, trimmed, with the id', () => {
    expect(campusChanges(row, edit({ name: ' Sciences campus ', sort: '4' }))).toEqual({
      id: row.id,
      name: 'Sciences campus',
      sort: 4,
    });
  });

  it('sends the point as [longitude, latitude] when either moves', () => {
    expect(campusChanges(row, edit({ latitude: '33.87' }))).toEqual({
      id: row.id,
      location: { type: 'Point', coordinates: [35.56, 33.87] },
    });
    expect(campusChanges(row, edit({ latitude: '33.860', longitude: '35.56000' }))).toEqual({});
  });

  it('rounds to 5 decimals, as the server does, before it compares', () => {
    expect(campusChanges(row, edit({ latitude: '33.860001' }))).toEqual({});
    expect(campusChanges(row, edit({ latitude: '33.870004' }))).toMatchObject({
      location: { coordinates: [35.56, 33.87] },
    });
  });

  it('saves a null outline for "use a circle", and the pasted polygon when it changes', () => {
    expect(campusChanges(row, edit({ outline: '  ' }))).toEqual({ id: row.id, geofence: null });
    expect(campusChanges(row, edit({ outline: JSON.stringify(OUTLINE, null, 2) }))).toEqual({});
    const next = { type: 'Polygon', coordinates: [OUTLINE.coordinates.flat().reverse()] };
    expect(campusChanges(row, edit({ outline: JSON.stringify(next) }))).toEqual({
      id: row.id,
      geofence: next,
    });
  });

  it('splits the aliases on commas and drops the empty ones', () => {
    expect(campusChanges(row, edit({ aliases: 'CSTM,Mkalles, ' }))).toEqual({});
    expect(campusChanges(row, edit({ aliases: 'CSTM' }))).toEqual({
      id: row.id,
      aliases: ['CSTM'],
    });
  });

  it('sends every field and no id or active for a new campus', () => {
    expect(campusChanges(null, valid())).toEqual({
      code: 'CZB-TAA',
      name: 'Taanayel campus',
      short_name: 'Taanayel',
      aliases: [],
      address: 'Taanayel',
      location: { type: 'Point', coordinates: [35.86, 33.8] },
      sort: 0,
    });
  });
});

describe('checkDraft', () => {
  it('accepts a good draft', () => {
    expect(checkDraft(valid(), { create: true })).toEqual({});
    expect(checkDraft(draftOf(row), { create: false })).toEqual({});
  });

  it.each([
    ['code', { code: 'czb' }],
    ['code', { code: 'TOOLONGX' }],
    ['name', { name: 'ab' }],
    ['name', { name: 'x'.repeat(121) }],
    ['shortName', { shortName: 'a' }],
    ['shortName', { shortName: 'x'.repeat(41) }],
    ['aliases', { aliases: 'aa,bb,cc,dd,ee,ff' }],
    ['aliases', { aliases: 'a' }],
    ['address', { address: ' ' }],
    ['address', { address: 'x'.repeat(201) }],
    ['latitude', { latitude: '33.04' }],
    ['latitude', { latitude: 'north' }],
    ['latitude', { latitude: '' }],
    ['longitude', { longitude: '36.64' }],
    ['outline', { outline: '{' }],
    ['outline', { outline: '{"type":"Point","coordinates":[35.5,33.8]}' }],
    ['sort', { sort: '-1' }],
    ['sort', { sort: '32768' }],
    ['sort', { sort: '1.5' }],
  ] as const)('refuses a bad %s (%o)', (field, over) => {
    expect(Object.keys(checkDraft({ ...valid(), ...over }, { create: true }))).toEqual([field]);
  });

  it('does not check the code of an existing campus, which cannot change', () => {
    expect(checkDraft(edit({ code: 'x' }), { create: false })).toEqual({});
  });

  it('refuses an outline of more than 200 vertices', () => {
    const ring = Array.from({ length: 201 }, (_, i) => [35.5 + i / 100_000, 33.8]);
    const outline = JSON.stringify({ type: 'Polygon', coordinates: [ring] });
    expect(Object.keys(checkDraft(edit({ outline }), { create: false }))).toEqual(['outline']);
  });
});

describe('movedMetres', () => {
  it('measures the move of the reference point', () => {
    expect(movedMetres(row, draftOf(row))).toBe(0);
    // 0.0045 degrees of latitude is about 500 m.
    expect(movedMetres(row, edit({ latitude: '33.8644' }))).toBeLessThan(500);
    expect(movedMetres(row, edit({ latitude: '33.8646' }))).toBeGreaterThan(500);
  });

  it('is 0 while the point cannot be read', () => {
    expect(movedMetres(row, edit({ latitude: '' }))).toBe(0);
  });
});
