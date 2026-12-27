// B94: what search_places may answer. Fictitious places.
import { describe, expect, it } from 'vitest';
import { parsePlaceHits } from './place-search.ts';

const row = {
  id: 'b9400000-0000-4000-8000-000000000001',
  name: 'Zeb Quarry',
  kind: 'locality',
  locality: 'Zeb Hills',
  district: 'Metn',
  point: { lat: 33.9, lng: 35.6 },
};
const second = { ...row, id: 'b9400000-0000-4000-8000-000000000002', kind: 'landmark' };

describe('parsePlaceHits', () => {
  it('keeps the order and says which rows are areas', () => {
    expect(parsePlaceHits([row, second])?.map((h) => [h.id, h.area])).toEqual([
      [row.id, true],
      [second.id, false],
    ]);
    expect(parsePlaceHits([])).toEqual([]);
  });

  it('accepts a full answer of eight, of every kind the server sends', () => {
    const kinds = ['landmark', 'highway_exit', 'meeting_point', 'locality'];
    const eight = Array.from({ length: 8 }, (_, i) => ({
      ...row,
      id: `${row.id.slice(0, -1)}${String(i)}`,
      kind: kinds[i % kinds.length],
    }));
    expect(parsePlaceHits(eight)).toHaveLength(8);
  });

  it('keeps only what the screen shows', () => {
    expect(parsePlaceHits([{ ...row, address: '1 Fake Street' }])?.[0]).not.toHaveProperty(
      'address',
    );
  });

  it.each([
    ['not a list', {}],
    ['a campus gate', [{ ...row, kind: 'campus_gate' }]],
    ['a point off the globe', [{ ...row, point: { lat: 91, lng: 0 } }]],
    ['no name', [{ ...row, name: '' }]],
    ['the same place twice', [row, row]],
    [
      'nine places',
      Array.from({ length: 9 }, (_, i) => ({ ...row, id: `${row.id.slice(0, -1)}${String(i)}` })),
    ],
    ['one bad row among good ones', [row, { ...second, district: null }]],
  ])('refuses %s', (_name, answer) => {
    expect(parsePlaceHits(answer)).toBeNull();
  });
});
