// The stop list of a viewer without a seat (05 P3, S0-95; DS-11): the trip's two ends and the other riders'
// pickups and drop-offs as the server shows them (08 V-9: areas or points with a locality, never a name, a label, a
// time or an id). Each of those is "Near {locality} (approximate)" with no time; the departure keeps its time, the
// campus is the promise. Pure: no server, no clock.
import type { SearchAreaStop, SearchPointStop } from '@cousj/api-client';
import { prospectStops } from '../prospect-stops';

const area = (locality: string | null, kind: 'pickup' | 'dropoff' = 'pickup'): SearchAreaStop => ({
  type: 'area',
  kind,
  centre: { lat: 33.97, lng: 35.62 },
  radiusM: 500,
  count: 2,
  locality,
});
const point = (locality: string | null): SearchPointStop => ({
  type: 'point',
  kind: 'pickup',
  point: { lat: 33.97, lng: 35.62 },
  locality,
});
const base = {
  direction: 'to_campus' as const,
  departureAt: '2026-12-16T05:20:00+00:00',
  latestArrivalAt: '2026-12-16T05:55:00+00:00',
  campus: 'CXA North Hill',
  originLabel: 'Jounieh',
  unnamedArea: 'the route',
};

describe('prospectStops', () => {
  it('to a campus: the departure, each area as a numbered prospect row, the campus, and the promise', () => {
    const { entries, promise } = prospectStops({
      ...base,
      middle: [area('Dekwaneh'), area('Zouk Mosbeh')],
    });
    expect(entries).toEqual([
      { kind: 'origin', at: new Date('2026-12-16T05:20:00+00:00'), place: 'Jounieh' },
      { kind: 'pickup', index: 1, who: 'prospect', area: 'Dekwaneh' },
      { kind: 'pickup', index: 2, who: 'prospect', area: 'Zouk Mosbeh' },
      { kind: 'campus', campus: 'CXA North Hill' },
    ]);
    expect(promise).toEqual({
      campus: 'CXA North Hill',
      at: new Date('2026-12-16T05:55:00+00:00'),
    });
  });

  it('a point (snapped or exact) is shown as an area too, and a stop with no locality gets the unnamed words', () => {
    const { entries } = prospectStops({
      ...base,
      middle: [point('Dekwaneh'), area(null, 'dropoff')],
    });
    expect(entries.slice(1, 3)).toEqual([
      { kind: 'pickup', index: 1, who: 'prospect', area: 'Dekwaneh' },
      { kind: 'dropoff', index: 2, who: 'prospect', area: 'the route' },
    ]);
  });

  it('carries nothing but the locality: no coordinates, centre or count reach a row', () => {
    const { entries } = prospectStops({ ...base, middle: [area('Dekwaneh')] });
    expect(JSON.stringify(entries)).not.toMatch(/33\.97|35\.62|radius|centre|count|point/);
  });

  it('from a campus: the departure and the areas, no campus row and no promise', () => {
    const { entries, promise } = prospectStops({
      ...base,
      direction: 'from_campus',
      latestArrivalAt: null,
      originLabel: 'CXA North Hill',
      middle: [area('Dekwaneh', 'dropoff')],
    });
    expect(entries.map((e) => e.kind)).toEqual(['origin', 'dropoff']);
    expect(promise).toBeUndefined();
  });

  it('no riders yet: just the two ends', () => {
    expect(prospectStops({ ...base, middle: [] }).entries.map((e) => e.kind)).toEqual([
      'origin',
      'campus',
    ]);
  });
});
