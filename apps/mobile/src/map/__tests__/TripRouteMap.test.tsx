// The route map behind M26 and M28 (05 §4.9; M28 part P3): it hands the passengers' areas and the tap on one to
// RouteMap as given, and nothing when there are none (M26, M23 draw no areas).
import { render } from '@testing-library/react-native';
import { TripRouteMap } from '../TripRouteMap';
import type { PinArea } from '../pin-areas';
import type { TripMapData } from '../trip-map';

const mockRoute = jest.fn<undefined, [Record<string, unknown>]>();
jest.mock('../RouteMap', () => ({
  RouteMap: (props: Record<string, unknown>) => {
    mockRoute(props);
    return null;
  },
}));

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
    await render(<TripRouteMap data={data} requestAreas={areas} onSelectArea={onSelectArea} />);
    const props = mockRoute.mock.calls.at(-1)?.[0];
    expect(props?.requestAreas).toBe(areas);
    expect(props?.onSelectArea).toBe(onSelectArea);
  });

  it('frames the trip below whatever covers the top of the map (M23 has no title bar)', async () => {
    await render(<TripRouteMap data={data} topCover={107} sheetHeight={300} />);
    const props = mockRoute.mock.calls.at(-1)?.[0];
    // The camera's ViewPadding keys, as MapLibre names them.
    expect(props?.padding).toMatchObject({ top: 155, bottom: 348 });
  });

  it('passes neither key when the screen has no areas', async () => {
    await render(<TripRouteMap data={data} />);
    const props = mockRoute.mock.calls.at(-1)?.[0] ?? {};
    expect('requestAreas' in props).toBe(false);
    expect('onSelectArea' in props).toBe(false);
  });
});

describe('TripRouteMap attribution (issue 1418, find-22)', () => {
  it('keeps the credit 8 dp above the sheet', async () => {
    await render(<TripRouteMap data={data} sheetHeight={200} />);
    expect(mockRoute.mock.calls.at(-1)?.[0]?.attributionBottom).toBe(208);
  });
});
