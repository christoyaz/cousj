// CousjMap's camera for the pin picker (05 M17; B27): the screen moves the camera (a tap recentres it, the zoom
// buttons step it, "Use my location" centres it) and learns where the map came to rest, which is the point
// under M17's fixed centre pin.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { createRef } from 'react';
import { renderWithI18n } from '../../test/render';
import { CousjMap, type CousjMapHandle } from '../CousjMap';
import type { MapUrls } from '../map-style';

const mockEaseTo = jest.fn();
const mockZoomTo = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  return {
    Map: (props: Record<string, unknown>) => <View testID="maplibre-map" {...props} />,
    Camera: ({ ref }: { ref?: import('react').Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({ easeTo: mockEaseTo, zoomTo: mockZoomTo }));
      return <View testID="maplibre-camera" />;
    },
    UserLocation: () => <View testID="maplibre-user-location" />,
    LocationManager: { requestPermissions: jest.fn() },
  };
});

const URLS: MapUrls = {
  tilesUrl: 'https://tiles.example.test/planet',
  glyphsUrl: 'https://tiles.example.test/fonts',
  spriteUrl: 'https://tiles.example.test/sprites/liberty',
};
const HIDDEN = { includeHiddenElements: true };

beforeEach(() => {
  mockEaseTo.mockClear();
  mockZoomTo.mockClear();
});

async function renderMap(onMoveEnd = jest.fn()) {
  const handle = createRef<CousjMapHandle>();
  await renderWithI18n(
    <CousjMap
      ref={handle}
      center={{ lat: 33.98, lng: 35.62 }}
      zoom={15}
      urls={URLS}
      onMoveEnd={onMoveEnd}
    />,
  );
  return { handle, onMoveEnd };
}

it('tells the screen where the map came to rest', async () => {
  const { onMoveEnd } = await renderMap();
  await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'regionDidChange', {
    nativeEvent: { center: [35.6189, 33.9811], zoom: 16, userInteraction: true },
  });
  expect(onMoveEnd).toHaveBeenCalledWith({ lat: 33.9811, lng: 35.6189 });
});

it('centres the camera on a point, and steps the zoom from where it rests', async () => {
  const { handle } = await renderMap();
  await act(() => handle.current?.easeTo({ lat: 33.9, lng: 35.6 }));
  expect(mockEaseTo).toHaveBeenCalledWith(expect.objectContaining({ center: [35.6, 33.9] }));

  await act(() => handle.current?.zoomBy(1));
  expect(mockZoomTo).toHaveBeenLastCalledWith(16, expect.anything());

  await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'regionDidChange', {
    nativeEvent: { center: [35.6, 33.9], zoom: 12.4, userInteraction: true },
  });
  await act(() => handle.current?.zoomBy(-1));
  expect(mockZoomTo).toHaveBeenLastCalledWith(11.4, expect.anything());
});

it('keeps the zoom inside the range the app allows (5 to 20)', async () => {
  const { handle } = await renderMap();
  await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'regionDidChange', {
    nativeEvent: { center: [35.6, 33.9], zoom: 19.6, userInteraction: true },
  });
  await act(() => handle.current?.zoomBy(1));
  expect(mockZoomTo).toHaveBeenLastCalledWith(20, expect.anything());
});

it('jumps instead of gliding when the phone asks for reduced motion (07 §10; 05 §4.9)', async () => {
  const reduced = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const { handle } = await renderMap();
  await act(() => handle.current?.easeTo({ lat: 33.9, lng: 35.6 }));
  expect(mockEaseTo).toHaveBeenLastCalledWith(expect.objectContaining({ duration: 0 }));
  await act(() => handle.current?.zoomBy(1));
  expect(mockZoomTo).toHaveBeenLastCalledWith(16, { duration: 0 });
  reduced.mockRestore();
});

it('glides otherwise', async () => {
  const { handle } = await renderMap();
  await act(() => handle.current?.easeTo({ lat: 33.9, lng: 35.6 }));
  expect(mockEaseTo).toHaveBeenLastCalledWith(expect.objectContaining({ duration: 300 }));
});
