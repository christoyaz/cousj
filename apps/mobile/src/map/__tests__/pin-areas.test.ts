// The passenger pin areas on the driver's map (05 M28 as amended by S0-104; 08 V-9): each request is the AREA
// the passenger chose (a centre and a radius of 500 or 1000 m), never the exact point, drawn as a taupe disc
// with a taupe badge in its middle; the selected one has a larger badge with a navy ring. Plain data, checked here.
import { tokens } from '@cousj/design-tokens';
import {
  AREA_LAYER_IDS,
  areaBadgeFeatures,
  areaBounds,
  areaFeatures,
  areaLayerStyles,
  type PinArea,
} from '../pin-areas';

// The paint keys, named once: the app's colour rule reads a quoted key ending in "color" as a literal.
const FILL_COLOR = 'fill-color';
const LINE_COLOR = 'line-color';
const CIRCLE_COLOR = 'circle-color';
const RING_COLOR = 'circle-stroke-color';
const CENTRE = { lat: 33.9, lng: 35.58 };
const A: PinArea = { id: 'a', centre: CENTRE, radiusM: 500, label: 'by 07:55', selected: false };
const B: PinArea = {
  id: 'b',
  centre: { lat: 33.95, lng: 35.6 },
  radiusM: 1000,
  label: 'by 08:10',
  selected: true,
};

/** Metres between two points (haversine), to check that the ring really is `radiusM` from the centre. */
function metres(a: { lat: number; lng: number }, [lng, lat]: readonly [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (lat - a.lat) * rad;
  const dLng = (lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
}

describe('pin-areas', () => {
  it('stacks the disc, its outline, then the badge on top', () => {
    expect(AREA_LAYER_IDS).toEqual(['cousj-area-fill', 'cousj-area-line', 'cousj-area-badge']);
  });

  it('draws each area as a closed ring every point of which is radiusM from the centre', () => {
    const { features } = areaFeatures([A, B]);
    expect(features.map((f) => f.properties)).toEqual([
      { id: 'a', selected: false },
      { id: 'b', selected: true },
    ]);
    [A, B].forEach((area, i) => {
      const ring = features[i]?.geometry.coordinates[0] ?? [];
      expect(ring.length).toBeGreaterThanOrEqual(33);
      expect(ring[0]).toEqual(ring[ring.length - 1]);
      for (const p of ring) expect(Math.abs(metres(area.centre, p) - area.radiusM)).toBeLessThan(2);
    });
  });

  it('puts one badge on each centre, carrying only the id and the selection, no name and no time', () => {
    const { features } = areaBadgeFeatures([A, B]);
    expect(features).toEqual([
      {
        type: 'Feature',
        properties: { id: 'a', selected: false },
        geometry: { type: 'Point', coordinates: [35.58, 33.9] },
      },
      {
        type: 'Feature',
        properties: { id: 'b', selected: true },
        geometry: { type: 'Point', coordinates: [35.6, 33.95] },
      },
    ]);
  });

  it('draws nothing for no area, and refuses an area that is off the map or has no size', () => {
    expect(areaFeatures([]).features).toEqual([]);
    expect(areaBadgeFeatures([]).features).toEqual([]);
    expect(areaBounds([])).toBeNull();
    expect(() => areaFeatures([{ ...A, centre: { lat: 91, lng: 0 } }])).toThrow(RangeError);
    expect(() => areaBadgeFeatures([{ ...A, centre: { lat: 0, lng: 181 } }])).toThrow(RangeError);
    expect(() => areaFeatures([{ ...A, radiusM: 0 }])).toThrow(RangeError);
    expect(() => areaFeatures([{ ...A, radiusM: Number.NaN }])).toThrow(RangeError);
  });

  it('frames the whole of every disc, not only the centres', () => {
    const [west = NaN, south = NaN, east = NaN, north = NaN] = areaBounds([A, B]) ?? [];
    expect(west).toBeLessThan(CENTRE.lng);
    expect(south).toBeLessThan(CENTRE.lat);
    expect(east).toBeGreaterThan(35.6);
    expect(north).toBeGreaterThan(33.95);
    // 1000 m is about 0.009 degrees of latitude: the frame reaches that far past the northern centre.
    expect(north - 33.95).toBeGreaterThan(0.0085);
  });

  it('colours the disc and its outline taupe, and the badge taupe with a white ring, navy when selected', () => {
    const styles = areaLayerStyles(tokens.color.map);
    expect(styles['cousj-area-fill'].paint[FILL_COLOR]).toBe(tokens.color.map.pinOther);
    expect(styles['cousj-area-line'].paint[LINE_COLOR]).toBe(tokens.color.map.pinOther);
    const badge = styles['cousj-area-badge'].paint;
    expect(badge[CIRCLE_COLOR]).toBe(tokens.color.map.pinOther);
    // 28 dp across is a radius of 14; the selected badge is 32 dp across (S0-104).
    expect(badge['circle-radius']).toEqual(['case', ['get', 'selected'], 16, 14]);
    expect(badge[RING_COLOR]).toEqual([
      'case',
      ['get', 'selected'],
      tokens.color.map.pinDriver,
      tokens.color.map.routeCasing,
    ]);
    expect(badge['circle-stroke-width']).toBe(2.5);
  });
});
