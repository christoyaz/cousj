// The zoom and whole-route buttons over a trip's map (07 §5.3; 05 §4.9; S0-66): at the end side above the credit
// and the sheet, hidden when the sheet leaves no room for them, which is the full sheet.
import { tokens } from '@cousj/design-tokens';
import type { RefObject } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapControls } from '../ui/MapControls';
import type { CousjMapHandle } from './CousjMap';
import { frame } from './frame-padding';

/** Three 48 dp buttons and two gaps. */
const BUTTONS = 3 * tokens.size.touchMin + 2 * tokens.space['2'];

export interface MapButtonsProps {
  map: RefObject<CousjMapHandle | null>;
  mapHeight: number;
  /** Height covered at the top, in dp. */
  topCover: number;
  /** Height the sheet covers at the bottom, in dp; nothing is drawn while it is 0. */
  sheetHeight: number;
}

export function MapButtons({ map, mapHeight, topCover, sheetHeight }: MapButtonsProps) {
  // The page's own top row (Back, Emergency) is kept clear, and the credit wraps at large text.
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const top = Math.max(topCover, insets.top + tokens.space['2'] + tokens.size.touchMin);
  const credit = tokens.space['6'] * fontScale * (fontScale >= 1.3 ? 2 : 1);
  const aboveCredit = tokens.space['2'] + credit + tokens.space['2'];
  const room = mapHeight - top - sheetHeight - tokens.space['2'] - aboveCredit;
  if (sheetHeight === 0) return null;
  return (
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
        onFitRoute={() => map.current?.fitRoute(frame(topCover, sheetHeight, mapHeight))}
      />
    </View>
  );
}
