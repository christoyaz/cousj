// The route map behind M26 and M28 (05 §4.9; M28 part P3): it hands the passengers' areas and the tap on one to
// RouteMap as given, and nothing when there are none (M26, M23 draw no areas).
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useEffect, useState, type Ref } from 'react';
import { Dimensions, I18nManager } from 'react-native';
import { renderWithI18n } from '../../test/render';
import { TripRouteMap } from '../TripRouteMap';
import type { PinArea } from '../pin-areas';
import type { TripMapData } from '../trip-map';

const mockRoute = jest.fn<undefined, [Record<string, unknown>]>();
const mockHandle = { zoomBy: jest.fn(), fitRoute: jest.fn() };
jest.mock('../RouteMap', () => {
  const { useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  return {
    RouteMap: ({ ref, ...props }: { ref?: Ref<unknown> } & Record<string, unknown>) => {
      useImperativeHandle(ref, () => mockHandle);
      mockRoute(props);
      return null;
    },
  };
});

const data: TripMapData = {
  parts: [],
  stops: [],
  campus: { at: { lat: 33.86, lng: 35.56 }, code: 'CST' },
};
const areas: PinArea[] = [
  { id: 'a', centre: { lat: 33.9, lng: 35.6 }, radiusM: 500, label: '07:55', selected: true },
];

beforeEach(() => mockRoute.mockClear());

describe('TripRouteMap', () => {
  it('passes the areas array itself and the tap handler to RouteMap', async () => {
    const onSelectArea = jest.fn();
    await renderWithI18n(
      <TripRouteMap data={data} requestAreas={areas} onSelectArea={onSelectArea} />,
    );
    const props = mockRoute.mock.calls.at(-1)?.[0];
    expect(props?.requestAreas).toBe(areas);
    expect(props?.onSelectArea).toBe(onSelectArea);
  });

  it('frames the trip below whatever covers the top of the map (M23 has no title bar)', async () => {
    await renderWithI18n(<TripRouteMap data={data} topCover={107} sheetHeight={300} />);
    const props = mockRoute.mock.calls.at(-1)?.[0];
    // The camera's ViewPadding keys, as MapLibre names them.
    expect(props?.padding).toMatchObject({ top: 155, bottom: 348 });
  });

  it('passes neither key when the screen has no areas', async () => {
    await renderWithI18n(<TripRouteMap data={data} />);
    const props = mockRoute.mock.calls.at(-1)?.[0] ?? {};
    expect('requestAreas' in props).toBe(false);
    expect('onSelectArea' in props).toBe(false);
  });
});

describe('TripRouteMap attribution (issue 1418, find-22)', () => {
  it('keeps the credit 8 dp above the sheet', async () => {
    await renderWithI18n(<TripRouteMap data={data} sheetHeight={200} />);
    expect(mockRoute.mock.calls.at(-1)?.[0]?.attributionBottom).toBe(208);
  });
});

// The map buttons and the framing (issue 1418, find-16 and publish-pin-7).
const HIDDEN = { includeHiddenElements: true };
const layout = (height: number) =>
  fireEvent(screen.getByTestId('trip.map.frame', HIDDEN), 'layout', {
    nativeEvent: { layout: { height } },
  });
// The sheet's height, changed from the test.
let setSheet: (height: number, index?: 0 | 1 | 2) => void = () => undefined;
function OnSheet() {
  const [[height, index], set] = useState<[number, 0 | 1 | 2]>([0, 0]);
  useEffect(() => {
    setSheet = (next, at = 0) => set([next, at]);
  }, [set]);
  return <TripRouteMap data={data} sheetHeight={height} sheetIndex={index} />;
}
const paddingBottom = () => (mockRoute.mock.calls.at(-1)?.[0].padding as { bottom: number }).bottom;

describe('TripRouteMap buttons and frame', () => {
  it('has zoom and fit route buttons above a sheet, and they move the camera', async () => {
    await renderWithI18n(<TripRouteMap data={data} sheetHeight={300} />);
    await layout(800);
    await fireEvent.press(screen.getByRole('button', { name: 'Zoom in' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Zoom out' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Show the whole route' }));
    expect(mockHandle.zoomBy.mock.calls).toEqual([[1], [-1]]);
    expect(mockHandle.fitRoute).toHaveBeenCalledWith(expect.objectContaining({ bottom: 348 }));
    expect(screen.queryByRole('button', { name: 'My location' })).toBeNull();
  });

  it('has none without a sheet, or when the sheet leaves no room for them', async () => {
    await renderWithI18n(<OnSheet />);
    await layout(800);
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
    await act(() => setSheet(300));
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeOnTheScreen();
    await act(() => setSheet(700));
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
  });

  it('follows the sheet to half, so the route stays above it, and stays put at full (List I)', async () => {
    await renderWithI18n(<OnSheet />);
    expect(paddingBottom()).toBe(48);
    await act(() => setSheet(300));
    expect(paddingBottom()).toBe(348);
    await act(() => setSheet(700, 1));
    expect(paddingBottom()).toBe(748);
    await act(() => setSheet(900, 2));
    expect(paddingBottom()).toBe(748);
    await act(() => setSheet(300));
    expect(paddingBottom()).toBe(348);
  });
});

describe('TripRouteMap and what else is on the page', () => {
  it('frames above the measured peek, however tall, not the height guessed before it (publish-pin-7)', async () => {
    await renderWithI18n(<OnSheet />);
    await act(() => setSheet(208));
    await act(() => setSheet(700));
    expect(paddingBottom()).toBe(748);
  });

  it("hides the buttons rather than put them under the page's top buttons", async () => {
    await renderWithI18n(<TripRouteMap data={data} sheetHeight={420} />);
    await layout(700);
    // 700 - 420 - 48 leaves 232 dp: the buttons and the credit's line need 208, the top row 56 more.
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
  });
});

// Critique, Sat 2 Jan: padding as tall as the map leaves no room and the camera zooms out to a continent.
describe('TripRouteMap on a sheet too tall to frame above', () => {
  const vertical = () => {
    const padding = mockRoute.mock.calls.at(-1)?.[0].padding as { top: number; bottom: number };
    return padding.top + padding.bottom;
  };
  const MAP = Dimensions.get('window').height;

  it('always leaves the route 120 dp of map', async () => {
    await renderWithI18n(<OnSheet />);
    for (const sheet of [300, MAP - 300, MAP - 200, MAP - 88, MAP]) {
      await act(() => setSheet(sheet));
      expect(MAP - vertical()).toBeGreaterThanOrEqual(120);
    }
  });

  it('keeps the last frame that fitted', async () => {
    await renderWithI18n(<OnSheet />);
    await act(() => setSheet(300));
    await act(() => setSheet(MAP - 88));
    expect(paddingBottom()).toBe(348);
  });

  it('frames below the floating Back on a page with no title bar', async () => {
    await renderWithI18n(<TripRouteMap data={data} sheetHeight={300} />);
    // 8 dp, the 48 dp button, then the 48 dp margin (no inset in tests).
    expect(mockRoute.mock.calls.at(-1)?.[0].padding).toMatchObject({ top: 104 });
  });

  it('frames clear of the button column at the end side', async () => {
    await renderWithI18n(<TripRouteMap data={data} sheetHeight={300} />);
    // The 48 dp margin, then the 48 dp buttons and their 8 dp inset.
    // The camera's ViewPadding keys are physical (MapLibre's own), as in frame-padding.ts.
    // eslint-disable-next-line no-restricted-syntax
    expect(mockRoute.mock.calls.at(-1)?.[0].padding).toMatchObject({ left: 48, right: 104 });
  });

  it('puts that room on the left on a right-to-left phone, where the buttons are', async () => {
    jest.replaceProperty(I18nManager, 'isRTL', true);
    await renderWithI18n(<TripRouteMap data={data} sheetHeight={300} />);
    // The camera's ViewPadding keys are physical (MapLibre's own), as in frame-padding.ts.
    // eslint-disable-next-line no-restricted-syntax
    expect(mockRoute.mock.calls.at(-1)?.[0].padding).toMatchObject({ left: 104, right: 48 });
    jest.restoreAllMocks();
  });
});
