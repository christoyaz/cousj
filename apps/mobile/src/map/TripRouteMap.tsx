// The fixed route map behind M26's and M23's sheet (05 §4.9; JD1): RouteMap fed with a trip's map data, framed
// inside the part of the screen the sheet leaves free (its height is the bottom padding, what covers the top the top). It fills its parent,
// under the sheet, and is hidden from screen readers like every map.
import { tokens } from '@cousj/design-tokens';
import { useMemo } from 'react';
import { View } from 'react-native';
import type { PinArea } from './pin-areas';
import { RouteMap } from './RouteMap';
import type { TripMapData } from './trip-map';

const FILL = { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 } as const;

/** Room kept around the drawn trip, in dp. */
const MARGIN = 48;

export interface TripRouteMapProps {
  data: TripMapData;
  /** Height the sheet covers at the bottom, in dp. */
  sheetHeight?: number;
  /** Height covered at the top, in dp: the status bar and a floating Back, on a page with no title bar. */
  topCover?: number;
  /** M28: the passengers' areas, one memoized array (a new one rebuilds every ring), and the tap on one. */
  requestAreas?: readonly PinArea[];
  onSelectArea?: (id: string) => void;
}

export function TripRouteMap({
  data,
  sheetHeight = 0,
  topCover = 0,
  requestAreas,
  onSelectArea,
}: TripRouteMapProps) {
  // The camera's ViewPadding is physical, not a style (MapLibre's own keys): equal on both sides, so no
  // right-to-left flip is lost.
  const padding = useMemo(
    () => ({
      top: topCover + MARGIN,
      // eslint-disable-next-line no-restricted-syntax
      left: MARGIN,
      // eslint-disable-next-line no-restricted-syntax
      right: MARGIN,
      bottom: sheetHeight + MARGIN,
    }),
    [sheetHeight, topCover],
  );
  return (
    <View style={FILL} pointerEvents="box-none">
      <RouteMap
        route={null}
        routeParts={data.parts}
        {...(data.departure === undefined ? {} : { departure: data.departure })}
        stops={data.stops}
        {...(data.myStop === undefined ? {} : { myStop: data.myStop })}
        campus={data.campus}
        {...(data.others === undefined ? {} : { others: data.others })}
        {...(requestAreas === undefined ? {} : { requestAreas })}
        {...(onSelectArea === undefined ? {} : { onSelectArea })}
        padding={padding}
        // 8 dp above the sheet, not on its edge.
        attributionBottom={sheetHeight + tokens.space['2']}
        testID="trip.map"
      />
    </View>
  );
}
