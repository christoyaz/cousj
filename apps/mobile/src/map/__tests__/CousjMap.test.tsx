// CousjMap (05 §4.9; B14b): the one MapLibre map of the app. It asks for location only when it opens, never
// before (Q8b); with location refused it still shows the map and a tap still places the pin by hand.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { createRef, type Ref } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { renderWithI18n } from '../../test/render';
import { CousjMap, type CousjMapHandle } from '../CousjMap';
import type { LocateOutcome, MapLocationPorts } from '../map-location';
import { forgetMapConfig } from '../map-config';
import type { MapUrls } from '../map-style';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  return {
    Map: (props: Record<string, unknown>) => <View testID="maplibre-map" {...props} />,
    Camera: ({ ref, ...props }: { ref?: Ref<unknown> } & Record<string, unknown>) => {
      useImperativeHandle(ref, () => ({ easeTo: jest.fn(), zoomTo: jest.fn() }));
      return <View testID="maplibre-camera" {...props} />;
    },
    UserLocation: () => <View testID="maplibre-user-location" />,
    LocationManager: { requestPermissions: jest.fn() },
  };
});

// Without `urls`, the map reads get_public_config() through the app's client (B14b part C)
const mockRpc = jest.fn<Promise<{ data: unknown; error: unknown }>, [string]>();
jest.mock('../../lib/supabase', () => ({
  getSupabase: () => ({ rpc: (name: string) => ({ abortSignal: () => mockRpc(name) }) }),
}));

const URLS: MapUrls = {
  tilesUrl: 'https://tiles.example.test/planet',
  glyphsUrl: 'https://tiles.example.test/fonts',
  spriteUrl: 'https://tiles.example.test/sprites/liberty',
};
const CENTER = { lat: 33.8655, lng: 35.5635 };
// The map is hidden from screen readers on purpose (its StopList twin speaks), so queries include it.
const HIDDEN = { includeHiddenElements: true };
const CREDIT = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap';

function fakePorts(granted: boolean, asked = false) {
  const calls: string[] = [];
  const ports: MapLocationPorts = {
    wasAsked: () => (calls.push('wasAsked'), Promise.resolve(asked)),
    markAsked: () => (calls.push('markAsked'), Promise.resolve()),
    request: () => (calls.push('request'), Promise.resolve(granted)),
    check: () => (calls.push('check'), Promise.resolve(granted)),
    position: () => Promise.resolve(null),
  };
  return { ports, calls };
}

const EXPLAINER =
  'CoUSJ can use your location once to place the pin near you. We store only the pin you confirm, never your location history. You can also drop the pin by hand.';
const CONTINUE = 'Continue';
const NOT_NOW = 'Not now';

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });

/** The pin picker's map, opened for the first time; the member answers the explainer, then the OS. */
async function open(granted: boolean, onPress = jest.fn(), answer = CONTINUE) {
  const fake = fakePorts(granted);
  await renderWithI18n(
    <CousjMap
      center={CENTER}
      urls={URLS}
      locationPorts={fake.ports}
      onPress={onPress}
      askLocation
    />,
  );
  await settle();
  await fireEvent.press(screen.getByRole('button', { name: answer }));
  await settle();
  return { ...fake, onPress };
}

describe('CousjMap', () => {
  it('a map that does not need the position (Home, the trip day) never asks and shows none', async () => {
    const fake = fakePorts(true, true);
    await renderWithI18n(<CousjMap center={CENTER} urls={URLS} locationPorts={fake.ports} />);
    await settle();
    expect(fake.calls).toEqual([]);
    expect(screen.queryByText(EXPLAINER)).toBeNull();
    expect(screen.queryByTestId('maplibre-user-location', HIDDEN)).toBeNull();
  });

  it('the pin picker asks only once on screen, and the OS prompt only after Continue', async () => {
    const fake = fakePorts(true);
    expect(fake.calls).toEqual([]);
    await renderWithI18n(
      <CousjMap center={CENTER} urls={URLS} locationPorts={fake.ports} askLocation />,
    );
    await settle();
    expect(screen.getByText(EXPLAINER)).toBeOnTheScreen();
    expect(fake.calls).toEqual(['wasAsked', 'markAsked']);
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE }));
    await settle();
    expect(fake.calls).toEqual(['wasAsked', 'markAsked', 'request']);
    expect(screen.queryByText(EXPLAINER)).toBeNull();
  });

  it('Not now shows no OS prompt, and the map and the hand-placed pin still work', async () => {
    const { calls, onPress } = await open(true, jest.fn(), NOT_NOW);
    expect(calls).not.toContain('request');
    expect(screen.queryByTestId('maplibre-user-location', HIDDEN)).toBeNull();
    await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'press', {
      nativeEvent: { lngLat: [35.5, 33.9], point: [1, 1] },
    });
    expect(onPress).toHaveBeenCalledWith({ lat: 33.9, lng: 35.5 });
  });

  it('leaving the map while the explainer is open does not block the next map (round 2)', async () => {
    // Shared ports, as the app's platform ports are: the first open marks the ask, the second only checks.
    let asked = false;
    const calls: string[] = [];
    const ports: MapLocationPorts = {
      wasAsked: () => (calls.push('wasAsked'), Promise.resolve(asked)),
      markAsked: () => ((asked = true), calls.push('markAsked'), Promise.resolve()),
      request: () => (calls.push('request'), Promise.resolve(true)),
      check: () => (calls.push('check'), Promise.resolve(true)),
      position: () => Promise.resolve(null),
    };
    const first = await renderWithI18n(
      <CousjMap center={CENTER} urls={URLS} locationPorts={ports} askLocation />,
    );
    await settle();
    expect(screen.getByText(EXPLAINER)).toBeOnTheScreen();
    await first.unmount();
    await settle();
    await renderWithI18n(
      <CousjMap center={CENTER} urls={URLS} locationPorts={ports} askLocation />,
    );
    await settle();
    expect(calls).toEqual(['wasAsked', 'markAsked', 'wasAsked', 'check']);
    expect(screen.getByTestId('maplibre-user-location', HIDDEN)).toBeOnTheScreen();
  });

  it('shows the member where they are when location is allowed', async () => {
    await open(true);
    expect(screen.getByTestId('maplibre-user-location', HIDDEN)).toBeOnTheScreen();
  });

  it('with location refused, shows the map, no position, and a tap places the pin by hand', async () => {
    const { onPress } = await open(false);
    expect(screen.getByTestId('maplibre-map', HIDDEN)).toBeOnTheScreen();
    expect(screen.queryByTestId('maplibre-user-location', HIDDEN)).toBeNull();
    await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'press', {
      nativeEvent: { lngLat: [35.56789, 33.87654], point: [10, 10] },
    });
    expect(onPress).toHaveBeenCalledWith({ lat: 33.87654, lng: 35.56789 });
  });

  it('gives the resolved style, hides itself from screen readers and draws our own credit', async () => {
    await open(false);
    const map = screen.getByTestId('maplibre-map', HIDDEN);
    expect(map).toHaveProp('accessible', false);
    expect(map).toHaveProp('importantForAccessibility', 'no-hide-descendants');
    expect(map).toHaveProp('attribution', false);
    expect(map).toHaveProp('logo', false);
    expect(map).not.toHaveProp('compass', false);
    expect(JSON.stringify(map.props.mapStyle)).toContain(URLS.tilesUrl);
    expect(screen.getByText(CREDIT)).toBeOnTheScreen();
  });

  it('holds the credit off both edges, so a wrapped one clears a rounded corner', async () => {
    await open(false);
    const row = screen.getByTestId('map-attribution-row', HIDDEN);
    expect(StyleSheet.flatten(row.props['style'] as ViewStyle)).toMatchObject({
      start: 8,
      end: 8,
      justifyContent: 'flex-end',
    });
  });

  it('opens on its centre, or frames the bounds a screen gives, inside its padding (B14b part D)', async () => {
    const ports = fakePorts(false).ports;
    const view = await renderWithI18n(
      <CousjMap center={CENTER} zoom={12} urls={URLS} locationPorts={ports} />,
    );
    expect(screen.getByTestId('maplibre-camera', HIDDEN)).toHaveProp('initialViewState', {
      center: [CENTER.lng, CENTER.lat],
      zoom: 12,
    });
    await view.unmount();
    const bounds = [35.5632, 33.8653, 35.6178, 33.9822] as const;
    const padding = { top: 64, bottom: 200 };
    await renderWithI18n(
      <CousjMap
        center={CENTER}
        bounds={bounds}
        padding={padding}
        urls={URLS}
        locationPorts={ports}
      />,
    );
    expect(screen.getByTestId('maplibre-camera', HIDDEN)).toHaveProp('initialViewState', {
      bounds: [...bounds],
      padding,
    });
  });

  it('shows no map, only the credit, when the config holds a bad URL (fails closed)', async () => {
    const fake = fakePorts(true);
    await renderWithI18n(
      <CousjMap
        center={CENTER}
        urls={{ ...URLS, tilesUrl: 'file:///x' }}
        locationPorts={fake.ports}
      />,
    );
    expect(screen.queryByTestId('maplibre-map', HIDDEN)).toBeNull();
    expect(fake.calls).toEqual([]);
  });

  describe('without URLs, from the public config (B14b part C)', () => {
    beforeEach(() => {
      forgetMapConfig();
      mockRpc.mockReset();
    });

    it('draws our own tiles with `self`', async () => {
      mockRpc.mockResolvedValue({
        data: {
          'map.tiles_source': 'self',
          'map.tiles_url': 'pmtiles://https://tiles.example.test/lebanon-20261214.pmtiles',
          'map.glyphs_url': 'https://tiles.example.test/fonts',
          'map.sprite_url': 'https://tiles.example.test/sprites/ofm_f384/ofm',
        },
        error: null,
      });
      await renderWithI18n(<CousjMap center={CENTER} locationPorts={fakePorts(false).ports} />);
      await settle();
      const style = JSON.stringify(screen.getByTestId('maplibre-map', HIDDEN).props.mapStyle);
      expect(style).toContain('pmtiles://https://tiles.example.test/lebanon-20261214.pmtiles');
      expect(style).not.toContain('openfreemap');
      expect(mockRpc).toHaveBeenCalledWith('get_public_config');
    });

    it('draws the OpenFreeMap fallback when the setting names it', async () => {
      mockRpc.mockResolvedValue({ data: { 'map.tiles_source': 'openfreemap' }, error: null });
      await renderWithI18n(<CousjMap center={CENTER} locationPorts={fakePorts(false).ports} />);
      await settle();
      const style = JSON.stringify(screen.getByTestId('maplibre-map', HIDDEN).props.mapStyle);
      expect(style).toContain('https://tiles.openfreemap.org/planet');
      expect(style).toContain('https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf');
      expect(screen.getByText(CREDIT)).toBeOnTheScreen();
    });

    it('draws no map, only the credit, when the config is unset or unreadable, and never asks', async () => {
      for (const answer of [
        { data: { 'map.tiles_source': 'self', 'map.tiles_url': '' }, error: null },
        { data: null, error: { code: '500' } },
      ]) {
        forgetMapConfig();
        mockRpc.mockResolvedValue(answer);
        const fake = fakePorts(true);
        const view = await renderWithI18n(
          <CousjMap center={CENTER} locationPorts={fake.ports} askLocation />,
        );
        await settle();
        expect(screen.queryByTestId('maplibre-map', HIDDEN)).toBeNull();
        expect(screen.getByText(CREDIT)).toBeOnTheScreen();
        expect(fake.calls).toEqual([]);
        await view.unmount();
      }
    });

    it('reads nothing when it is given its URLs', async () => {
      await renderWithI18n(
        <CousjMap center={CENTER} urls={URLS} locationPorts={fakePorts(false).ports} />,
      );
      await settle();
      expect(mockRpc).not.toHaveBeenCalled();
    });
  });
});

// Review round 1 (M1): the open-time explainer and the button's share one card, so neither promise is orphaned.
describe('CousjMap locate: one explainer for both asks', () => {
  function freshPorts(): MapLocationPorts {
    let granted = false;
    return {
      wasAsked: () => Promise.resolve(false),
      markAsked: () => Promise.resolve(),
      request: () => ((granted = true), Promise.resolve(true)),
      check: () => Promise.resolve(granted),
      position: () => Promise.resolve({ lat: 33.9, lng: 35.5, accuracyM: 10 }),
    };
  }

  it('one Continue answers the open-time ask and a tap on Use my location made while it is up', async () => {
    const handle = createRef<CousjMapHandle>();
    const onGranted = jest.fn();
    await renderWithI18n(
      <CousjMap
        ref={handle}
        center={CENTER}
        urls={URLS}
        locationPorts={freshPorts()}
        onLocationGranted={onGranted}
        askLocation
      />,
    );
    await settle();
    let outcome: LocateOutcome | null = null;
    await act(() => {
      void handle.current?.locate().then((o) => (outcome = o));
    });
    await settle();
    await fireEvent.press(screen.getByRole('button', { name: CONTINUE }));
    await settle();
    expect(outcome).toMatchObject({ kind: 'found', fresh: true });
    expect(screen.queryByText(EXPLAINER)).toBeNull();
    // The open-time ask settled too: its grant was told, and a later map on the same ports is not left waiting.
    expect(onGranted).toHaveBeenCalled(); // the route records the consent once
    expect(screen.getByTestId('maplibre-user-location', HIDDEN)).toBeOnTheScreen();
  });

  it('leaving the map while the button’s explainer is up answers it "Not now", never leaves it waiting', async () => {
    const handle = createRef<CousjMapHandle>();
    const view = await renderWithI18n(
      <CousjMap ref={handle} center={CENTER} urls={URLS} locationPorts={freshPorts()} />,
    );
    let outcome: LocateOutcome | null = null;
    await act(() => {
      void handle.current?.locate().then((o) => (outcome = o));
    });
    await settle();
    expect(screen.getByText(EXPLAINER)).toBeOnTheScreen();
    await view.unmount();
    await settle();
    expect(outcome).toEqual({ kind: 'declined' });
  });
});

// Large text on a small phone (run 53022163681): the card grew past the room above the sheet, so its buttons
// were under it. The card now stops at the sheet and scrolls.
describe('CousjMap location explainer at large text', () => {
  async function card(height: number, explainerTop: number, covered: number) {
    await renderWithI18n(
      <CousjMap
        center={CENTER}
        urls={URLS}
        locationPorts={fakePorts(false).ports}
        askLocation
        explainerTop={explainerTop}
        attributionBottom={covered}
      />,
    );
    await settle();
    await fireEvent(screen.getByTestId('cousj-map'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height } },
    });
    return screen.getByTestId('map-location-explainer');
  }
  const maxHeight = (box: { props: { style?: unknown } }) =>
    StyleSheet.flatten(box.props.style as ViewStyle).maxHeight;
  const scrolled = () => screen.getByTestId('map-location-explainer-scroll');
  const button = (name: string) => screen.getByRole('button', { name });

  it('ends at the sheet, with the words scrolling and the buttons staying', async () => {
    expect(maxHeight(await card(640, 88, 280))).toBe(640 - 88 - 280);
    expect(scrolled()).toContainElement(screen.getByText(EXPLAINER));
    expect(scrolled()).not.toContainElement(button(CONTINUE));
    expect(scrolled()).not.toContainElement(button(NOT_NOW));
  });

  // 320x569 with the test ribbon and a peek sheet of 309 at font 2.0.
  it('with little room, scrolls the buttons with the words, so that all can be reached', async () => {
    expect(maxHeight(await card(505, 64, 317))).toBe(505 - 64 - 317);
    expect(scrolled()).toContainElement(screen.getByText(EXPLAINER));
    expect(scrolled()).toContainElement(button(CONTINUE));
    expect(scrolled()).toContainElement(button(NOT_NOW));
  });

  it('is left as it is under a full sheet, which covers it', async () => {
    expect(maxHeight(await card(640, 88, 552))).toBeUndefined();
  });
});
