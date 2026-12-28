// The map at the top of M29 (05 M29 as amended by S0-108): the driver's current route, the route through the new
// stop dashed, and the requester's point, framed in a band above the answer. Like every map it is hidden from
// screen readers: the stop's label and the effect lines under it say the same (05 §4.9).
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RouteMap } from '../../../map';
import { useAppTheme } from '../../../theme/theme';
import type { RequestMapData } from '../request-map';

/** The map's least height, in dp; it takes the room the answer's sheet leaves (M29). */
const BAND = 220;
/** Room kept around what is drawn, in dp. */
const MARGIN = 32;

/* eslint-disable no-restricted-syntax -- the camera's ViewPadding is physical, as TripRouteMap's */
const framing = (top: number, bottom: number) => ({ top, bottom, left: MARGIN, right: MARGIN });
/* eslint-enable no-restricted-syntax */

export function RequestMap({ data }: { data: RequestMapData }) {
  const theme = useAppTheme();
  const { top } = useSafeAreaInsets();
  const { base, preview, pin } = data;
  return (
    <View
      style={{ flex: 1, minHeight: BAND, backgroundColor: theme.colors.surfaceVariant }}
      pointerEvents="box-none"
    >
      <RouteMap
        route={null}
        routeParts={base.parts}
        {...(base.departure === undefined ? {} : { departure: base.departure })}
        stops={base.stops}
        campus={base.campus}
        {...(preview === undefined ? {} : { previewRoute: preview })}
        {...(pin === undefined ? {} : { requestPin: pin })}
        padding={framing(top + MARGIN + theme.size.touchMin, MARGIN + theme.radius.xl)}
        // The credit stays above the sheet, which covers the map's foot (07 §5.3).
        attributionBottom={theme.radius.xl + theme.space['2']}
        testID="request.map"
      />
    </View>
  );
}
