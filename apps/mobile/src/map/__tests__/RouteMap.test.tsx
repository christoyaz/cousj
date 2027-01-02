// RouteMap (05 §4.4 RouteMap, §4.9; 07 §5.3, §6.4; B14b part D): CousjMap with the trip drawn on it, the
// route line on its white casing, the trip's campus and the markers, as symbol layers in 07 §6.4's order.
import { tokens } from '@cousj/design-tokens';
import { useState } from 'react';
import { Dimensions } from 'react-native';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { renderWithI18n } from '../../test/render';
import type { MapLocationPorts } from '../map-location';
import type { MapUrls } from '../map-style';
import { CHIP_IMAGE } from '../chip-layers';
import { MARKER_IMAGES } from '../marker-images';
import { CLUSTER_IMAGE } from '../cluster-layers';
import { OTHER_IMAGE } from '../other-layers';
import { MARKER_IMAGE, ROUTE_LAYER_IDS, routeLayerStyles } from '../route-layers';
import { RouteMap } from '../RouteMap';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const named =
    (prefix: string) =>
    ({ id, ...props }: Record<string, unknown>) => (
      <View testID={`${prefix}${String(id)}`} {...props} />
    );
  return {
    Map: (props: Record<string, unknown>) => <View testID="maplibre-map" {...props} />,
    Camera: (props: Record<string, unknown>) => <View testID="maplibre-camera" {...props} />,
    UserLocation: () => null,
    Images: (props: Record<string, unknown>) => <View testID="maplibre-images" {...props} />,
    GeoJSONSource: named('source:'),
    Layer: named('layer:'),
    LocationManager: { requestPermissions: jest.fn() },
  };
});
jest.mock('../../lib/supabase', () => ({
  getSupabase: () => ({ rpc: () => ({ abortSignal: () => new Promise(() => undefined) }) }),
}));

const URLS: MapUrls = {
  tilesUrl: 'https://tiles.example.test/planet',
  glyphsUrl: 'https://tiles.example.test/fonts',
  spriteUrl: 'https://tiles.example.test/sprites/liberty',
};
const HIDDEN = { includeHiddenElements: true };
const NEVER_ASKED: MapLocationPorts = {
  wasAsked: () => Promise.resolve(true),
  markAsked: () => Promise.resolve(),
  request: () => Promise.resolve(false),
  check: () => Promise.resolve(false),
  position: () => Promise.resolve(null),
};
const KASLIK = { lat: 33.9822, lng: 35.6178 };
const ZOUK = { lat: 33.9722, lng: 35.6104 };
const JDEIDEH = { lat: 33.8939, lng: 35.5612 };
const CST = { lat: 33.8653, lng: 35.5632 };
const CREDIT = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap';

// The disc and its outline are always mounted, first, so a disc that arrives later never lands above the route.
const DISC_LAYERS = ['cousj-area-fill', 'cousj-area-line'];
const layers = () =>
  screen.getAllByTestId(/^layer:/, HIDDEN).map((l) => String(l.props.testID).slice(6));
interface Drawn {
  features: { properties: Record<string, unknown>; geometry: { coordinates: unknown[] } }[];
}
const data = (id: string) => screen.getByTestId(`source:${id}`, HIDDEN).props.data as Drawn;
const layer = (id: string) => screen.getByTestId(`layer:${id}`, HIDDEN);

describe('RouteMap', () => {
  it('draws the trip on the map in 07 §6.4 order: route, campus, stops, departure, my pickup on top', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[KASLIK, ZOUK, JDEIDEH, CST]}
        departure={KASLIK}
        stops={[
          { at: ZOUK, n: 1, mine: true },
          { at: JDEIDEH, n: 2 },
        ]}
        myStop={ZOUK}
        campus={{ at: CST, code: 'CST' }}
      />,
    );
    expect(layers()).toEqual([...DISC_LAYERS, ...ROUTE_LAYER_IDS]);
    expect(data('cousj-route').features.map((f) => f.geometry.coordinates.length)).toEqual([4]);
    expect(data('cousj-campus').features.map((f) => f.properties)).toEqual([{ code: 'CST' }]);
    expect(data('cousj-markers').features.map((f) => f.properties.kind)).toEqual([
      'departure',
      'stop',
      'stop',
      'mine',
    ]);
  });

  it('has an image for every numbered stop a four-seat trip can draw (07 §5.3)', () => {
    for (const n of [1, 2, 3, 4]) {
      for (const mine of [false, true]) {
        expect(MARKER_IMAGES).toHaveProperty([MARKER_IMAGE.stop(n, mine)]);
      }
    }
  });

  it('writes the campus name and the time chips only when it is given them (07 §6.4)', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[KASLIK, CST]}
        chips={[{ at: KASLIK, text: '07:41' }]}
        campus={{ at: CST, code: 'CST', shortName: 'CST Mar Roukoz' }}
      />,
    );
    expect(layers()).toEqual(expect.arrayContaining(['cousj-campus-labels', 'cousj-chips']));
    expect(data('cousj-campus').features.map((f) => f.properties)).toEqual([
      { code: 'CST', name: 'CST Mar Roukoz' },
    ]);
    expect(data('cousj-chips').features.map((f) => f.properties)).toEqual([{ text: '07:41' }]);
  });

  it('draws a route cut in pieces as one line per piece (JD1)', async () => {
    const parts = [
      [KASLIK, ZOUK],
      [JDEIDEH, CST],
    ];
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={null}
        routeParts={parts}
        campus={{ at: CST, code: 'CST' }}
      />,
    );
    expect(data('cousj-route').features.map((f) => f.geometry.coordinates.length)).toEqual([2, 2]);
  });

  it('registers the marker images the layers name, before the sources that draw them (part E)', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={null}
        campus={{ at: CST, code: 'CST' }}
      />,
    );
    const images = screen.getByTestId('maplibre-images', HIDDEN).props.images as Record<
      string,
      unknown
    >;
    expect(Object.keys(images).sort()).toEqual(
      [
        MARKER_IMAGE.departure,
        MARKER_IMAGE.mine,
        MARKER_IMAGE.request,
        MARKER_IMAGE.campus,
        MARKER_IMAGE.campusBlock,
        CHIP_IMAGE,
        OTHER_IMAGE,
        CLUSTER_IMAGE,
        ...[1, 2, 3, 4].flatMap((n) => [MARKER_IMAGE.stop(n, false), MARKER_IMAGE.stop(n, true)]),
      ].sort(),
    );
    expect(images).toBe(MARKER_IMAGES);
  });

  it('draws each layer from its own source (review round 1)', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={null}
        campus={{ at: CST, code: 'CST' }}
      />,
    );
    const of = (id: string) =>
      within(screen.getByTestId(`source:${id}`, HIDDEN))
        .getAllByTestId(/^layer:/, HIDDEN)
        .map((l) => String(l.props.testID).slice(6));
    expect(of('cousj-route')).toEqual(['cousj-route-casing', 'cousj-route']);
    expect(of('cousj-campus')).toEqual(['cousj-campus-pins', 'cousj-campus-block']);
    expect(of('cousj-markers')).toEqual([
      'cousj-stops',
      'cousj-departure-pin',
      'cousj-my-pickup-pin',
    ]);
  });

  it('gives each layer its paint and layout from the tokens', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[KASLIK, CST]}
        campus={{ at: CST, code: 'CST' }}
      />,
    );
    const styles = routeLayerStyles(
      tokens.color.map,
      tokens.size.mapRoute,
      Dimensions.get('window').fontScale,
    );
    for (const id of ROUTE_LAYER_IDS) {
      const { props } = layer(id);
      expect({ ...props, testID: undefined }).toEqual({ ...styles[id], testID: undefined });
    }
  });

  it('keeps every layer mounted with nothing to draw, so a stop added later never changes the order', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={null}
        campus={{ at: CST, code: 'CST' }}
      />,
    );
    expect(layers()).toEqual([...DISC_LAYERS, ...ROUTE_LAYER_IDS]);
    expect(data('cousj-route').features).toEqual([]);
    expect(data('cousj-markers').features).toEqual([]);
  });

  it('frames the route, the markers and the campus, inside the padding a screen gives for its sheet', async () => {
    const padding = { top: 64, bottom: 260 };
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[ZOUK, CST]}
        departure={KASLIK}
        campus={{ at: CST, code: 'CST' }}
        padding={padding}
      />,
    );
    expect(screen.getByTestId('maplibre-camera', HIDDEN)).toHaveProp('initialViewState', {
      bounds: [CST.lng, CST.lat, KASLIK.lng, KASLIK.lat],
      padding,
    });
  });

  it('stays hidden from screen readers (its StopList speaks) and keeps the credit visible', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[KASLIK, CST]}
        campus={{ at: CST, code: 'CST' }}
        attributionBottom={160}
      />,
    );
    expect(screen.getByTestId('maplibre-map', HIDDEN)).toHaveProp(
      'importantForAccessibility',
      'no-hide-descendants',
    );
    expect(screen.getByText(CREDIT)).toBeOnTheScreen();
  });

  it('never asks for the position: the route map is not the pin picker', async () => {
    const calls: string[] = [];
    const ports: MapLocationPorts = {
      wasAsked: () => (calls.push('wasAsked'), Promise.resolve(false)),
      markAsked: () => (calls.push('markAsked'), Promise.resolve()),
      request: () => (calls.push('request'), Promise.resolve(true)),
      check: () => (calls.push('check'), Promise.resolve(true)),
      position: () => Promise.resolve(null),
    };
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={ports}
        route={[KASLIK, CST]}
        campus={{ at: CST, code: 'CST' }}
      />,
    );
    expect(calls).not.toContain('request');
    expect(calls).not.toContain('markAsked');
  });
  it('adds the dashed preview under the route and the request pin above it (M29)', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[KASLIK, CST]}
        previewRoute={[KASLIK, ZOUK, CST]}
        requestPin={ZOUK}
        campus={{ at: CST, code: 'CST' }}
      />,
    );
    expect(layers()).toEqual([
      ...DISC_LAYERS,
      'cousj-route-casing',
      'cousj-route',
      'cousj-preview-casing',
      'cousj-preview',
      'cousj-request-pin',
      'cousj-campus-pins',
      'cousj-campus-block',
      'cousj-stops',
      'cousj-departure-pin',
      'cousj-my-pickup-pin',
    ]);
    // The kept route is drawn over the preview, so it stays solid and only the detour shows dashed.
    for (const id of ['cousj-preview-casing', 'cousj-preview'])
      expect(layer(id).props['beforeId']).toBe('cousj-route-casing');
    expect(data('cousj-preview').features.map((f) => f.geometry.coordinates.length)).toEqual([3]);
    expect(data('cousj-request-pin').features.map((f) => f.geometry.coordinates)).toEqual([
      [ZOUK.lng, ZOUK.lat],
    ]);
  });

  it("draws the driver's live car above everything, grey when stale, and mounts nothing without one (B38a)", async () => {
    let setCar: (car: { at: typeof ZOUK; stale: boolean } | undefined) => void = () => undefined;
    function WithCar() {
      const [car, set] = useState<{ at: typeof ZOUK; stale: boolean } | undefined>(undefined);
      setCar = set;
      return (
        <RouteMap
          urls={URLS}
          locationPorts={NEVER_ASKED}
          route={[KASLIK, CST]}
          campus={{ at: CST, code: 'CST' }}
          {...(car === undefined ? {} : { car })}
        />
      );
    }
    await renderWithI18n(<WithCar />);
    expect(screen.queryByTestId('source:cousj-driver-live', HIDDEN)).toBeNull();
    await act(() => {
      setCar({ at: ZOUK, stale: false });
    });
    expect(layers().at(-1)).toBe('cousj-driver-live');
    expect(data('cousj-driver-live').features).toEqual([
      {
        type: 'Feature',
        properties: { stale: false },
        geometry: { type: 'Point', coordinates: [ZOUK.lng, ZOUK.lat] },
      },
    ]);
    // the next position moves the car and a stale one greys it (the source is rebuilt on each new point)
    await act(() => {
      setCar({ at: JDEIDEH, stale: true });
    });
    expect(data('cousj-driver-live').features).toEqual([
      {
        type: 'Feature',
        properties: { stale: true },
        geometry: { type: 'Point', coordinates: [JDEIDEH.lng, JDEIDEH.lat] },
      },
    ]);
  });

  it('keeps the car above the areas badges too', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[KASLIK, CST]}
        campus={{ at: CST, code: 'CST' }}
        requestAreas={[
          { id: 'pin-a', centre: ZOUK, radiusM: 500, label: 'by 07:55', selected: false },
        ]}
        car={{ at: ZOUK, stale: false }}
      />,
    );
    expect(layers().at(-1)).toBe('cousj-driver-live');
  });

  it('gives each request area its time chip, clear of the badge (07 §6.4, S0-104)', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[KASLIK, CST]}
        campus={{ at: CST, code: 'CST' }}
        requestAreas={[
          { id: 'pin-a', centre: ZOUK, radiusM: 500, label: 'by 07:55', selected: false },
        ]}
      />,
    );
    expect(data('cousj-chips').features).toEqual([
      expect.objectContaining({
        properties: { text: 'by 07:55', badge: true },
        geometry: { type: 'Point', coordinates: [ZOUK.lng, ZOUK.lat] },
      }),
    ]);
  });

  it('draws the other drivers under my route and their circles under the chips', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[KASLIK, CST]}
        campus={{ at: CST, code: 'CST' }}
        others={[{ at: ZOUK, parts: [[ZOUK, CST]], text: 'Pickup 07:24' }]}
      />,
    );
    const drawn = layers();
    expect(drawn.indexOf('cousj-other-route')).toBeLessThan(drawn.indexOf('cousj-route'));
    expect(drawn).toEqual(expect.arrayContaining(['cousj-other-starts', 'cousj-other-chips']));
    // The circles are alternatives: my pins and the selected start stay on top (07 §5.3); the chips go above them.
    expect(drawn.indexOf('cousj-other-starts')).toBeLessThan(drawn.indexOf('cousj-my-pickup-pin'));
    expect(drawn.indexOf('cousj-other-starts')).toBeLessThan(drawn.indexOf('cousj-departure-pin'));
    expect(drawn.indexOf('cousj-other-chips')).toBeGreaterThan(
      drawn.indexOf('cousj-my-pickup-pin'),
    );
    expect(data('cousj-other-starts').features).toHaveLength(1);
  });

  it('mounts neither extra source when the screen gives no preview and no dot', async () => {
    await renderWithI18n(
      <RouteMap
        urls={URLS}
        locationPorts={NEVER_ASKED}
        route={[KASLIK, CST]}
        campus={{ at: CST, code: 'CST' }}
      />,
    );
    expect(screen.queryByTestId('source:cousj-preview', HIDDEN)).toBeNull();
    expect(screen.queryByTestId('source:cousj-request-pin', HIDDEN)).toBeNull();
  });

  describe('request areas (M28)', () => {
    const AREA_A = { id: 'pin-a', centre: ZOUK, radiusM: 500, label: 'by 07:55', selected: false };
    const AREA_B = {
      id: 'pin-b',
      centre: JDEIDEH,
      radiusM: 1000,
      label: 'by 08:10',
      selected: true,
    };

    it('draws each area as a disc under the route and its badge above the markers', async () => {
      await renderWithI18n(
        <RouteMap
          urls={URLS}
          locationPorts={NEVER_ASKED}
          route={[KASLIK, ZOUK, CST]}
          campus={{ at: CST, code: 'CST' }}
          requestAreas={[AREA_A, AREA_B]}
          onSelectArea={jest.fn()}
        />,
      );
      const ids = layers();
      expect(ids).toEqual([
        'cousj-area-fill',
        'cousj-area-line',
        ...ROUTE_LAYER_IDS,
        'cousj-area-badge',
        'cousj-chips',
      ]);
      expect(data('cousj-areas').features.map((f) => f.properties)).toEqual([
        { id: 'pin-a', selected: false },
        { id: 'pin-b', selected: true },
      ]);
      expect(data('cousj-area-badges').features.map((f) => f.geometry.coordinates)).toEqual([
        [ZOUK.lng, ZOUK.lat],
        [JDEIDEH.lng, JDEIDEH.lat],
      ]);
    });

    it('keeps the disc source mounted, empty, when there is no area, and still draws the one-pin dot (M29)', async () => {
      await renderWithI18n(
        <RouteMap
          urls={URLS}
          locationPorts={NEVER_ASKED}
          route={null}
          campus={{ at: CST, code: 'CST' }}
          requestPin={ZOUK}
        />,
      );
      expect(data('cousj-areas').features).toEqual([]);
      expect(screen.queryByTestId('source:cousj-area-badges', HIDDEN)).toBeNull();
      expect(screen.getByTestId('source:cousj-request-pin', HIDDEN)).toBeTruthy();
    });

    it('keeps the disc source before the route when the areas arrive after the map is mounted', async () => {
      let setAreas: (areas: (typeof AREA_A)[]) => void = () => undefined;
      function Late() {
        const [areas, set] = useState<(typeof AREA_A)[]>([]);
        setAreas = set;
        return (
          <RouteMap
            urls={URLS}
            locationPorts={NEVER_ASKED}
            route={[KASLIK, CST]}
            campus={{ at: CST, code: 'CST' }}
            requestAreas={areas}
          />
        );
      }
      await renderWithI18n(<Late />);
      const before = layers();
      await act(() => {
        setAreas([AREA_A]);
        return Promise.resolve();
      });
      expect(before.slice(0, 2)).toEqual(['cousj-area-fill', 'cousj-area-line']);
      expect(layers()).toEqual([...before, 'cousj-area-badge', 'cousj-chips']);
    });

    it('gives the tapped area id from its badge or its disc, and ignores a tap on nothing of ours', async () => {
      const onSelectArea = jest.fn();
      await renderWithI18n(
        <RouteMap
          urls={URLS}
          locationPorts={NEVER_ASKED}
          route={null}
          campus={{ at: CST, code: 'CST' }}
          requestAreas={[AREA_A, AREA_B]}
          onSelectArea={onSelectArea}
        />,
      );
      const press = (source: string, features: object[]) =>
        fireEvent(screen.getByTestId(`source:${source}`, HIDDEN), 'press', {
          nativeEvent: { features },
        });
      await press('cousj-area-badges', [{ properties: { id: 'pin-a' } }]);
      await press('cousj-areas', [{ properties: { id: 'pin-b' } }]);
      await press('cousj-areas', []);
      await press('cousj-area-badges', [{ properties: { selected: true } }]);
      expect(onSelectArea.mock.calls).toEqual([['pin-a'], ['pin-b']]);
    });

    it('frames the whole of every disc together with the route and the campus', async () => {
      await renderWithI18n(
        <RouteMap
          urls={URLS}
          locationPorts={NEVER_ASKED}
          route={[JDEIDEH, CST]}
          campus={{ at: CST, code: 'CST' }}
          requestAreas={[{ ...AREA_B, centre: KASLIK }]}
        />,
      );
      const view = screen.getByTestId('maplibre-camera', HIDDEN).props.initialViewState as {
        bounds: number[];
      };
      const [, south = NaN, , north = NaN] = view.bounds;
      // The disc is 1000 m wide: the frame reaches 0.009 degrees north of its centre, the route's own extent.
      expect(north).toBeGreaterThan(KASLIK.lat + 0.0085);
      expect(south).toBeLessThanOrEqual(CST.lat);
    });

    it('logs no coordinate of an area', async () => {
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
        jest.spyOn(console, m).mockImplementation(() => undefined),
      );
      await renderWithI18n(
        <RouteMap
          urls={URLS}
          locationPorts={NEVER_ASKED}
          route={null}
          campus={{ at: CST, code: 'CST' }}
          requestAreas={[AREA_A]}
        />,
      );
      for (const spy of spies) {
        expect(JSON.stringify(spy.mock.calls)).not.toContain(String(ZOUK.lat));
        spy.mockRestore();
      }
    });
  });
});
