// The fixed route map behind M26's and M23's sheet (05 §4.9; JD1): RouteMap fed with a trip's map data, framed
// inside the part of the screen the sheet leaves free (its height is the bottom padding, what covers the top the top). It fills its parent,
// under the sheet, and is hidden from screen readers like every map.
import { tokens } from '@cousj/design-tokens';
import { useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapControls } from '../ui/MapControls';
import type { CousjMapHandle } from './CousjMap';
import { frame, useFramePadding } from './frame-padding';
import type { PinArea } from './pin-areas';
import { RouteMap } from './RouteMap';
import type { TripMapData } from './trip-map';

const FILL = { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 } as const;

/** Three 48 dp buttons and two gaps. */
const BUTTONS = 3 * tokens.size.touchMin + 2 * tokens.space['2'];

export interface TripRouteMapProps {
  data: TripMapData;
  /** Height the sheet covers at the bottom, in dp. */
  sheetHeight?: number;
  /** Which of its three heights it rests at; left out for a sheet with one. */
  sheetIndex?: 0 | 1 | 2;
  /** Height covered at the top, in dp: the status bar and a floating Back, on a page with no title bar. */
  topCover?: number;
  /** M28: the passengers' areas, one memoized array (a new one rebuilds every ring), and the tap on one. */
  requestAreas?: readonly PinArea[];
  onSelectArea?: (id: string) => void;
}

export function TripRouteMap({
  data,
  sheetHeight = 0,
  sheetIndex,
  topCover = 0,
  requestAreas,
  onSelectArea,
}: TripRouteMapProps) {
  const padding = useFramePadding(topCover, sheetHeight, sheetIndex);
  const map = useRef<CousjMapHandle>(null);
  const [height, setHeight] = useState(0);
  // Hidden when the sheet leaves no room for them, which is the full sheet (05 §4.9).
  // The page's own top row (Back, Emergency) is kept clear too, and the credit wraps at large text.
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const top = Math.max(topCover, insets.top + tokens.space['2'] + tokens.size.touchMin);
  const credit = tokens.space['6'] * fontScale * (fontScale >= 1.3 ? 2 : 1);
  const aboveCredit = tokens.space['2'] + credit + tokens.space['2'];
  const room = height - top - sheetHeight - tokens.space['2'] - aboveCredit;
  return (
    <View
      style={FILL}
      pointerEvents="box-none"
      testID="trip.map.frame"
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    >
      <RouteMap
        ref={map}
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
      {sheetHeight === 0 ? null : (
        <View
          style={{
            position: 'absolute',
            end: tokens.space['2'],
            bottom: sheetHeight + tokens.space['2'] + aboveCredit,
          }}
          pointerEvents="box-none"
        >
          <MapControls
            hidden={room < BUTTONS}
            onZoomIn={() => map.current?.zoomBy(1)}
            onZoomOut={() => map.current?.zoomBy(-1)}
            onFitRoute={() => map.current?.fitRoute(frame(topCover, sheetHeight))}
          />
        </View>
      )}
    </View>
  );
}
