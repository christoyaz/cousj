// CousjMap's camera for the pin picker (05 M17; B27): the screen moves the camera (a tap recentres it, the zoom
// buttons step it, "Use my location" centres it) and learns where the map came to rest, which is the point
// under M17's fixed centre pin.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { createRef, useEffect, useState } from 'react';
import { renderWithI18n } from '../../test/render';
import { CousjMap, type CousjMapHandle } from '../CousjMap';
import type { MapUrls } from '../map-style';

const mockEaseTo = jest.fn();
const mockZoomTo = jest.fn();
const mockFitBounds = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  return {
    Map: (props: Record<string, unknown>) => <View testID="maplibre-map" {...props} />,
    Camera: ({ ref }: { ref?: import('react').Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({
        easeTo: mockEaseTo,
        zoomTo: mockZoomTo,
        fitBounds: mockFitBounds,
      }));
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
  mockFitBounds.mockClear();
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
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
  const { handle } = await renderMap();
  await act(() => handle.current?.easeTo({ lat: 33.9, lng: 35.6 }));
  expect(mockEaseTo).toHaveBeenLastCalledWith(expect.objectContaining({ duration: 0 }));
  await act(() => handle.current?.zoomBy(1));
  expect(mockZoomTo).toHaveBeenLastCalledWith(16, { duration: 0 });
});

it('glides otherwise', async () => {
  const { handle } = await renderMap();
  await act(() => handle.current?.easeTo({ lat: 33.9, lng: 35.6 }));
  expect(mockEaseTo).toHaveBeenLastCalledWith(expect.objectContaining({ duration: 300 }));
});

// The route framed above the sheet (issue 1418, publish-pin-7).
const BOUNDS = [35.5, 33.8, 35.7, 34.0] as const;
// The camera's ViewPadding keys are physical, as MapLibre names them.
// eslint-disable-next-line no-restricted-syntax
const pad = (bottom: number) => ({ top: 48, left: 48, right: 48, bottom });
// The screen's room above the sheet, changed from the test.
let setBottom: (bottom: number) => void = () => undefined;
function Framed({ refit = true }: { refit?: boolean }) {
  const [bottom, set] = useState(48);
  useEffect(() => {
    setBottom = set;
  }, [set]);
  return (
    <CousjMap
      center={{ lat: 33.9, lng: 35.6 }}
      urls={URLS}
      bounds={BOUNDS}
      padding={pad(bottom)}
      refit={refit}
    />
  );
}
const pan = (userInteraction: boolean) =>
  fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'regionDidChange', {
    nativeEvent: { center: [35.6, 33.9], zoom: 12, userInteraction },
  });

it('frames the box again when the room above the sheet is measured', async () => {
  await renderWithI18n(<Framed />);
  expect(mockFitBounds).not.toHaveBeenCalled();
  await pan(false);
  await act(() => setBottom(348));
  expect(mockFitBounds).toHaveBeenCalledWith([...BOUNDS], { padding: pad(348), duration: 300 });
});

it('leaves the map where the member put it', async () => {
  await renderWithI18n(<Framed />);
  await pan(true);
  await act(() => setBottom(348));
  expect(mockFitBounds).not.toHaveBeenCalled();
});

it('never reframes a screen that did not ask', async () => {
  await renderWithI18n(<Framed refit={false} />);
  await act(() => setBottom(348));
  expect(mockFitBounds).not.toHaveBeenCalled();
});

it('fits the route on demand, above the sheet as it stands', async () => {
  const handle = createRef<CousjMapHandle>();
  await renderWithI18n(
    <CousjMap
      ref={handle}
      center={{ lat: 33.9, lng: 35.6 }}
      urls={URLS}
      bounds={BOUNDS}
      padding={pad(48)}
    />,
  );
  await act(() => handle.current?.fitRoute(pad(500)));
  expect(mockFitBounds).toHaveBeenCalledWith([...BOUNDS], { padding: pad(500), duration: 300 });
});

it('frames the box once more when the map has loaded: an earlier move is dropped on Android', async () => {
  await renderWithI18n(<Framed />);
  await act(() => setBottom(348));
  mockFitBounds.mockClear();
  await fireEvent(screen.getByTestId('maplibre-map', HIDDEN), 'didFinishLoadingMap');
  expect(mockFitBounds).toHaveBeenCalledWith([...BOUNDS], { padding: pad(348), duration: 300 });
});
