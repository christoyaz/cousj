import { describe, expect, it } from 'vitest';
import { parseSavedSearch, parseSavedSearches, parseSavedSearchDeleted } from './saved-searches.ts';

const ROW = {
  id: 'a9100000-0000-4000-8000-000000000001',
  campus_id: 'a1100000-0000-4000-8000-000000000001',
  direction: 'to_campus',
  pin: { lat: 33.97, lng: 35.6 },
  point_label: 'Gemmayzeh',
  weekdays: 1,
  window_start: '07:25',
  window_end: '07:55',
  created_at: '2026-12-24T02:03:40.183807+00:00',
};

describe('parseSavedSearch', () => {
  it('reads a saved ride into camel case', () => {
    expect(parseSavedSearch(ROW)).toEqual({
      id: ROW.id,
      campusId: ROW.campus_id,
      direction: 'to_campus',
      pin: { lat: 33.97, lng: 35.6 },
      pointLabel: 'Gemmayzeh',
      weekdays: 1,
      windowStart: '07:25',
      windowEnd: '07:55',
    });
  });

  it.each([
    ['direction', 'sideways'],
    ['weekdays', 0],
    ['weekdays', 128],
    ['window_start', '7:25'],
    ['window_end', '24:00'],
    ['point_label', ''],
    ['pin', { lat: 91, lng: 35 }],
    ['id', 'not-a-uuid'],
  ])('refuses a bad %s (%j)', (field, value) => {
    expect(parseSavedSearch({ ...ROW, [field]: value })).toBeNull();
  });
});

describe('parseSavedSearches', () => {
  it('reads the list in the server order, and refuses it whole for one bad row', () => {
    const second = { ...ROW, id: 'a9100000-0000-4000-8000-000000000002' };
    expect(parseSavedSearches([second, ROW])?.map((r) => r.id)).toEqual([second.id, ROW.id]);
    expect(parseSavedSearches([])).toEqual([]);
    expect(parseSavedSearches([ROW, { ...ROW, weekdays: 0 }])).toBeNull();
    expect(parseSavedSearches(null)).toBeNull();
  });
});

describe('parseSavedSearchDeleted', () => {
  it('reads the deleted id', () => {
    expect(parseSavedSearchDeleted({ id: ROW.id })).toEqual({ id: ROW.id });
    expect(parseSavedSearchDeleted({})).toBeNull();
  });
});
