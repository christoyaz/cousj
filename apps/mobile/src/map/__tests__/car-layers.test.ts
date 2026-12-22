// The driver's live car on the passenger's map (05 M36; 07 §6.2; B38a): a navy dot with the white ring, grey once the
// last position is stale. Plain data, so the colours, the ring and the refused point are checked here.
import { tokens } from '@cousj/design-tokens';
import { CAR_LAYER_ID, carFeatures, carLayerStyle } from '../car-layers';

// The paint keys, named once: the app's colour rule reads a quoted key ending in "color" as a literal.
const CIRCLE_COLOR = 'circle-color';
const RING_COLOR = 'circle-stroke-color';
const KASLIK = { lat: 33.9822, lng: 35.6178 };

describe('car-layers', () => {
  it('draws the car as a navy circle with the white ring, grey when the feature says stale', () => {
    const style = carLayerStyle(tokens.color.map);
    expect(CAR_LAYER_ID).toBe('cousj-driver-live');
    expect(style.type).toBe('circle');
    expect(style.paint[CIRCLE_COLOR]).toEqual([
      'case',
      ['get', 'stale'],
      tokens.color.map.stale,
      tokens.color.map.liveCarBody,
    ]);
    expect(style.paint[RING_COLOR]).toBe(tokens.color.map.routeCasing);
    expect(style.paint['circle-stroke-width']).toBe(2.5);
  });

  it('holds the point as [lng, lat] with its staleness, and nothing without a car', () => {
    expect(carFeatures({ at: KASLIK, stale: true }).features).toEqual([
      {
        type: 'Feature',
        properties: { stale: true },
        geometry: { type: 'Point', coordinates: [KASLIK.lng, KASLIK.lat] },
      },
    ]);
    expect(carFeatures(undefined).features).toEqual([]);
  });

  it.each([
    ['a latitude off the map', { lat: 91, lng: 35 }],
    ['a longitude off the map', { lat: 33, lng: 181 }],
    ['not a number', { lat: Number.NaN, lng: 35 }],
  ])('refuses %s, never drawing it somewhere wrong', (_name, at) => {
    expect(() => carFeatures({ at, stale: false })).toThrow(RangeError);
  });
});
