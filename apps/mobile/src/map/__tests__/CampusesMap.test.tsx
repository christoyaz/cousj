// CampusesMap (05 M11, §4.9; B14b): Home's map, every active campus as a pin with its short name, framed to show
// them all. A tap on a pin gives that campus's id (M22 opens with it chosen). It draws no other member's point,
// route or position (05 M11 P1, P5), and, like every map, it is hidden from screen readers.
import { fireEvent, waitFor, screen } from '@testing-library/react-native';
import { createRef, type Ref } from 'react';
import { renderWithI18n } from '../../test/render';
import type { MapLocationPorts } from '../map-location';
import type { MapUrls } from '../map-style';
import { CampusesMap } from '../CampusesMap';
import type { CousjMapHandle } from '../CousjMap';
import { TopOffset } from '../../ui/RibbonFrame';
import { fitFrame } from '../home-frame';
import { Dimensions } from 'react-native';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockEaseTo = jest.fn<undefined, [unknown]>();
const mockExpansionZoom = jest.fn<Promise<number>, [number]>();
jest.mock('@maplibre/maplibre-react-native', () => {
  const { useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const named =
    (prefix: string) =>
    ({ id, ...props }: Record<string, unknown>) => (
      <View testID={`${prefix}${String(id)}`} {...props} />
    );
  return {
    Map: (props: Record<string, unknown>) => <View testID="maplibre-map" {...props} />,
    Camera: ({ ref, ...props }: { ref?: Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({ easeTo: mockEaseTo, zoomTo: jest.fn() }));
      return <View testID="maplibre-camera" {...props} />;
    },
    UserLocation: () => <View testID="maplibre-user-location" />,
    Images: (props: Record<string, unknown>) => <View testID="maplibre-images" {...props} />,
    GeoJSONSource: ({ ref, id, ...props }: Record<string, unknown> & { ref?: Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({ getClusterExpansionZoom: mockExpansionZoom }));
      return <View testID={`source:${String(id)}`} {...props} />;
    },
    Layer: named('layer:'),
    LocationManager: { requestPermissions: jest.fn() },
  };
});
// The config read is the real one unless a test gives its answer: `mockNoConfig` makes it answer "none usable".
let mockNoConfig = false;
jest.mock('../map-config', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual<object>('../map-config'),
    useMapUrls: (_enabled: boolean, onNone?: () => void) => {
      useEffect(() => {
        if (mockNoConfig) onNone?.();
      }, [onNone]);
      return null;
    },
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
const PORTS: MapLocationPorts = {
  wasAsked: () => Promise.resolve(true),
  markAsked: () => Promise.resolve(),
  request: () => Promise.resolve(false),
  check: () => Promise.resolve(false),
  position: () => Promise.resolve(null),
};
const CST = {
  id: 'cst-id',
  code: 'CST',
  shortName: 'CST Mar Roukoz',
  at: { lat: 33.8653, lng: 35.5632 },
};
const CSH = {
  id: 'csh-id',
  code: 'CSH',
  shortName: 'CSH Sciences humaines',
  at: { lat: 33.8886, lng: 35.4955 },
};

interface Drawn {
  features: { properties: Record<string, unknown>; geometry: { coordinates: number[] } }[];
}
const data = () => screen.getByTestId('source:cousj-campus', HIDDEN).props.data as Drawn;
const camera = () =>
  screen.getByTestId('maplibre-camera', HIDDEN).props.initialViewState as Record<string, unknown>;
const render = (props: Partial<Parameters<typeof CampusesMap>[0]> = {}) =>
  renderWithI18n(
    <CampusesMap
      campuses={[CST, CSH]}
      onSelect={jest.fn()}
      urls={URLS}
      locationPorts={PORTS}
      {...props}
    />,
  );

describe('CampusesMap', () => {
  it('draws every campus as a pin and a name block, and nothing else', async () => {
    await render();
    expect(
      screen.getAllByTestId(/^layer:/, HIDDEN).map((l) => String(l.props.testID).slice(6)),
    ).toEqual([
      'cousj-campus-labels',
      'cousj-campus-cluster-labels',
      'cousj-campus-pins',
      'cousj-campus-cluster',
      'cousj-campus-block',
    ]);
    expect(data().features.map((f) => f.properties)).toEqual([
      { id: 'cst-id', code: 'CST', name: CST.shortName, bit: 1 },
      { id: 'csh-id', code: 'CSH', name: CSH.shortName, bit: 2 },
    ]);
    expect(data().features.map((f) => f.geometry.coordinates)).toEqual([
      [35.5632, 33.8653],
      [35.4955, 33.8886],
    ]);
    expect(screen.queryByTestId('source:cousj-route', HIDDEN)).toBeNull();
    expect(screen.queryByTestId('source:cousj-markers', HIDDEN)).toBeNull();
  });

  it('clusters pins that would overlap, up to zoom 14, naming the members by a mask (07 §6.4)', async () => {
    await render();
    const source = screen.getByTestId('source:cousj-campus', HIDDEN);
    expect(source.props).toMatchObject({
      cluster: true,
      clusterRadius: 32,
      clusterMaxZoom: 14,
      clusterMinPoints: 2,
      clusterProperties: { mask: ['+', ['get', 'bit']] },
    });
  });

  const tapCluster = () =>
    fireEvent(screen.getByTestId('source:cousj-campus', HIDDEN), 'press', {
      nativeEvent: {
        features: [
          {
            properties: { cluster_id: 7, point_count: 2, mask: 3 },
            geometry: { type: 'Point', coordinates: [35.53, 33.87] },
          },
        ],
      },
    });

  it('zooms to the level where a tapped cluster splits (07 §6.4)', async () => {
    mockExpansionZoom.mockResolvedValueOnce(9);
    const onSelect = jest.fn();
    await render({ onSelect });
    await tapCluster();
    expect(mockExpansionZoom).toHaveBeenCalledWith(7);
    await waitFor(() =>
      expect(mockEaseTo).toHaveBeenCalledWith(
        expect.objectContaining({ center: [35.53, 33.87], zoom: 9 }),
      ),
    );
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps the camera still when the map cannot say where a cluster splits', async () => {
    mockExpansionZoom.mockRejectedValueOnce(new Error('gone'));
    mockEaseTo.mockClear();
    await render();
    await tapCluster();
    expect(mockEaseTo).not.toHaveBeenCalled();
  });

  it('frames all the campuses, and centres on a lone one at the default zoom', async () => {
    await render();
    expect(camera().bounds).toEqual([35.4955, 33.8653, 35.5632, 33.8886]);
    await screen.unmount();
    await render({ campuses: [CST] });
    expect(camera()).toMatchObject({ center: [35.5632, 33.8653] });
    expect(camera().bounds).toBeUndefined();
  });

  it('opens on the focus: the rounded area with its campus, centred, zoom 9 to 13, and no bounds', async () => {
    await render({ focus: { area: { lat: 33.84, lng: 35.88 }, campus: CST.at } });
    const view = camera();
    expect(view.bounds).toBeUndefined();
    const [lng, lat] = view.center as number[];
    expect(lng).toBeCloseTo((35.88 + 35.5632) / 2, 4);
    expect(lat).toBeCloseTo((33.84 + 33.8653) / 2, 3);
    expect(view.zoom as number).toBeGreaterThanOrEqual(9);
    expect(view.zoom as number).toBeLessThanOrEqual(13);
  });

  it('draws the position dot only when told the permission was given earlier, and never asks', async () => {
    await render();
    expect(screen.queryByTestId('maplibre-user-location', HIDDEN)).toBeNull();
    await screen.unmount();
    await render({ showPosition: true });
    expect(screen.getByTestId('maplibre-user-location', HIDDEN)).toBeTruthy();
  });

  it('gives the tapped campus id, and ignores a tap that is not on a pin', async () => {
    const onSelect = jest.fn();
    await render({ onSelect });
    const source = screen.getByTestId('source:cousj-campus', HIDDEN);
    await fireEvent(source, 'press', {
      nativeEvent: { features: [{ properties: { id: 'csh-id' } }] },
    });
    await fireEvent(source, 'press', { nativeEvent: { features: [] } });
    await fireEvent(source, 'press', {
      nativeEvent: { features: [{ properties: { code: 'CST' } }] },
    });
    expect(onSelect.mock.calls).toEqual([['csh-id']]);
  });

  it('gives the screen the camera handle, for the zoom buttons', async () => {
    const handle = createRef<CousjMapHandle>();
    await render({ ref: handle });
    expect(handle.current?.zoomBy).toEqual(expect.any(Function));
  });

  it('tells when the style loaded or failed, and when the URLs cannot make one', async () => {
    const onLoadState = jest.fn();
    await render({ onLoadState });
    const map = screen.getByTestId('maplibre-map', HIDDEN);
    await fireEvent(map, 'didFailLoadingMap');
    await fireEvent(map, 'didFinishLoadingMap');
    expect(onLoadState.mock.calls).toEqual([['failed'], ['loaded']]);
    await screen.unmount();
    const unusable = jest.fn();
    await render({
      onLoadState: unusable,
      urls: { ...URLS, tilesUrl: 'ftp://tiles.example.test' },
    });
    expect(unusable.mock.calls).toEqual([['failed']]);
  });

  it('tells when the map config could not be read, which draws no map at all', async () => {
    mockNoConfig = true;
    try {
      const onLoadState = jest.fn();
      await render({ onLoadState, urls: undefined });
      expect(onLoadState.mock.calls[0]).toEqual(['failed']);
      expect(screen.queryByTestId('maplibre-map', HIDDEN)).toBeNull();
    } finally {
      mockNoConfig = false;
    }
  });

  it('is hidden from screen readers', async () => {
    await render();
    expect(screen.getByTestId('maplibre-map', HIDDEN).props.accessible).toBe(false);
  });
});

it('frames the focus in the page under the ribbon, not in the whole window', async () => {
  const focus = { area: { lat: 34.12, lng: 35.56 }, campus: CST.at };
  const padding = { top: 96, bottom: 320 };
  const { width, height } = Dimensions.get('window');
  await renderWithI18n(
    <TopOffset.Provider value={48}>
      <CampusesMap
        campuses={[CST, CSH]}
        onSelect={jest.fn()}
        focus={focus}
        padding={padding}
        urls={URLS}
        locationPorts={PORTS}
      />
    </TopOffset.Provider>,
  );
  const want = fitFrame(
    [focus.area, focus.campus],
    { width, height: height - 48 },
    // The camera's ViewPadding is physical, not a style.
    // eslint-disable-next-line no-restricted-syntax
    { left: 0, right: 0, ...padding },
  );
  expect((camera().zoom ?? (camera().initialViewState as { zoom: number }).zoom) as number).toBe(
    want.zoom,
  );
});

describe('CampusesMap: the compass', () => {
  it('places the compass where the screen asks, clear of its own buttons', async () => {
    // MapLibre's ornament position is physical, as its camera padding is.
    /* eslint-disable no-restricted-syntax */
    await render({ compassPosition: { top: 64, right: 16 } });
    expect(screen.getByTestId('maplibre-map', HIDDEN).props.compassPosition).toEqual({
      top: 64,
      right: 16,
    });
    /* eslint-enable no-restricted-syntax */
  });
});
