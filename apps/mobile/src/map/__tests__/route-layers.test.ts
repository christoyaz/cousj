// The route map's overlay layers (07 §6.4 items 3, 5 and 7; §5.3 RouteLine, CampusMarker, StopMarker,
// DepartureMarker, MyPickupMarker; 05 §4.9; B14b part D): the GeoJSON each layer draws and the layers' paint and
// layout, as plain data, so the order, the colours, the widths and the collision rules are checked here.
import { tokens } from '@cousj/design-tokens';
import {
  MARKER_IMAGE,
  PIN_TIP_OFFSET,
  ROUTE_LAYER_IDS,
  campusFeatures,
  markerFeatures,
  routeBounds,
  routeFeatures,
  routePartsFeatures,
  routeLayerStyles,
} from '../route-layers';

const KASLIK = { lat: 33.9822, lng: 35.6178 };
const ZOUK = { lat: 33.9722, lng: 35.6104 };
const JDEIDEH = { lat: 33.8939, lng: 35.5612 };
const CST = { lat: 33.8653, lng: 35.5632 };

describe('route-layers', () => {
  it('stacks our layers in 07 §6.4 order: the route, then the campus, then the stops, my pickup last', () => {
    expect(ROUTE_LAYER_IDS).toEqual([
      'cousj-route-casing',
      'cousj-route',
      'cousj-campus-pins',
      'cousj-campus-block',
      'cousj-stops',
      'cousj-departure-pin',
      'cousj-my-pickup-pin',
    ]);
  });

  it('draws the route as one line, in [lng, lat] order, and nothing for fewer than two points', () => {
    expect(routeFeatures([KASLIK, CST])).toEqual({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [
              [KASLIK.lng, KASLIK.lat],
              [CST.lng, CST.lat],
            ],
          },
        },
      ],
    });
    expect(routeFeatures([KASLIK]).features).toEqual([]);
    expect(routeFeatures([]).features).toEqual([]);
    expect(routeFeatures(null).features).toEqual([]);
  });

  it('draws the trip one campus, never clustered', () => {
    expect(campusFeatures({ at: CST, code: 'CST' })).toEqual({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { code: 'CST' },
          geometry: { type: 'Point', coordinates: [CST.lng, CST.lat] },
        },
      ],
    });
  });

  it('gives each marker its kind and image: the departure, the numbered stops (mine in teal), my pickup', () => {
    const { features } = markerFeatures({
      departure: KASLIK,
      stops: [
        { at: ZOUK, n: 1, mine: true },
        { at: JDEIDEH, n: 2 },
      ],
      myStop: ZOUK,
    });
    expect(
      features.map((f) => [f.properties.kind, f.properties.icon, f.geometry.coordinates]),
    ).toEqual([
      ['departure', MARKER_IMAGE.departure, [KASLIK.lng, KASLIK.lat]],
      ['stop', MARKER_IMAGE.stop(1, true), [ZOUK.lng, ZOUK.lat]],
      ['stop', MARKER_IMAGE.stop(2, false), [JDEIDEH.lng, JDEIDEH.lat]],
      ['mine', MARKER_IMAGE.mine, [ZOUK.lng, ZOUK.lat]],
    ]);
    expect(MARKER_IMAGE.stop(2, false)).toBe('mk-stop-2');
    expect(MARKER_IMAGE.stop(1, true)).toBe('mk-stop-you-1');
  });

  it('leaves out what the viewer has not got: no departure, no stops, no pin of their own', () => {
    expect(markerFeatures({ stops: [] }).features).toEqual([]);
  });

  it('refuses a point that is not on the map rather than drawing it somewhere wrong', () => {
    expect(() => routeFeatures([KASLIK, { lat: Number.NaN, lng: 35.5 }])).toThrow(RangeError);
    expect(() => campusFeatures({ at: { lat: 91, lng: 35.5 }, code: 'CST' })).toThrow(RangeError);
    expect(() => markerFeatures({ stops: [{ at: { lat: 33.9, lng: 181 }, n: 1 }] })).toThrow(
      RangeError,
    );
  });

  it('frames every point it draws, or nothing when there is none', () => {
    expect(routeBounds([KASLIK, CST, JDEIDEH, undefined])).toEqual([
      JDEIDEH.lng,
      CST.lat,
      KASLIK.lng,
      KASLIK.lat,
    ]);
    expect(routeBounds([undefined])).toBeNull();
  });

  describe('routeLayerStyles', () => {
    const s = routeLayerStyles(tokens.color.map, tokens.size.mapRoute);

    it('grows the numbered stops with the text size, up to 1.5 times (07 §3.3)', () => {
      const sizeAt = (scale: number) =>
        routeLayerStyles(tokens.color.map, tokens.size.mapRoute, scale)['cousj-stops'].layout;
      expect(sizeAt(1)).toMatchObject({ 'icon-size': 1 });
      expect(sizeAt(1.3)).toMatchObject({ 'icon-size': 1.3 });
      expect(sizeAt(2)).toMatchObject({ 'icon-size': 1.5 });
      expect(sizeAt(0.85)).toMatchObject({ 'icon-size': 0.85 });
    });

    it('draws the route navy on a white casing, round, widths from size.mapRoute from z10 to z16', () => {
      const round = { 'line-cap': 'round', 'line-join': 'round' };
      expect(s['cousj-route-casing']).toMatchObject({ type: 'line', layout: round });
      expect(s['cousj-route-casing']).toHaveProperty(
        ['paint', 'line-color'],
        tokens.color.map.routeCasing,
      );
      expect(s['cousj-route-casing']).toHaveProperty(
        ['paint', 'line-width'],
        ['interpolate', ['linear'], ['zoom'], 10, 8, 16, 13],
      );
      expect(s['cousj-route']).toMatchObject({ type: 'line', layout: round });
      expect(s['cousj-route']).toHaveProperty(['paint', 'line-color'], tokens.color.map.route);
      expect(s['cousj-route']).toHaveProperty(
        ['paint', 'line-width'],
        ['interpolate', ['linear'], ['zoom'], 10, 4, 16, 7],
      );
      expect(Object.keys((s['cousj-route'] as { paint: object }).paint).sort()).toEqual([
        'line-color',
        'line-width',
      ]);
    });

    it('always draws the campus pin, and blocks base labels under it with an invisible box', () => {
      expect(s['cousj-campus-pins']).toEqual({
        type: 'symbol',
        layout: {
          'icon-image': MARKER_IMAGE.campus,
          'icon-anchor': 'bottom',
          'icon-offset': [0, PIN_TIP_OFFSET],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
      expect(s['cousj-campus-block']).toEqual({
        type: 'symbol',
        layout: {
          'icon-image': MARKER_IMAGE.campusBlock,
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': false,
        },
      });
    });

    it('draws each marker kind with its anchor, always shown and claiming its space', () => {
      const claim = { 'icon-allow-overlap': true, 'icon-ignore-placement': false };
      expect(s['cousj-stops']).toEqual({
        type: 'symbol',
        filter: ['==', ['get', 'kind'], 'stop'],
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-anchor': 'center',
          'icon-size': 1,
          ...claim,
        },
      });
      expect(s['cousj-departure-pin']).toEqual({
        type: 'symbol',
        filter: ['==', ['get', 'kind'], 'departure'],
        layout: { 'icon-image': ['get', 'icon'], 'icon-anchor': 'center', ...claim },
      });
      expect(s['cousj-my-pickup-pin']).toEqual({
        type: 'symbol',
        filter: ['==', ['get', 'kind'], 'mine'],
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-anchor': 'bottom',
          'icon-offset': [0, PIN_TIP_OFFSET],
          ...claim,
        },
      });
    });

    it('has a style for every layer it stacks, and no other', () => {
      expect(Object.keys(s).sort()).toEqual([...ROUTE_LAYER_IDS].sort());
    });
  });
});

describe('routePartsFeatures (JD1: a route cut in pieces draws one line per piece)', () => {
  it('is one line per piece, never a chord across the gap between two', () => {
    const pieces = routePartsFeatures([[KASLIK, CST], [ZOUK, KASLIK], [ZOUK]]);
    expect(pieces.features).toHaveLength(2);
    expect(pieces.features[1]?.geometry.coordinates).toEqual([
      [ZOUK.lng, ZOUK.lat],
      [KASLIK.lng, KASLIK.lat],
    ]);
  });
});
