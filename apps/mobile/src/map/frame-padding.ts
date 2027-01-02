// The camera's padding for a route map under a sheet (05 §4.9; issue 1418, publish-pin-7).
import { useMemo, useState } from 'react';
import { I18nManager, useWindowDimensions } from 'react-native';
import { useTopOffset } from '../ui/RibbonFrame';

/** Room kept around the drawn trip, in dp. */
const MARGIN = 48;
/** The least map a route is framed in: padding as tall as the map zooms the camera out to a continent. */
const MIN_ROOM = 120;
/** The map buttons' column at the end side: 48 dp and their 8 dp inset (MapButtons, drawn under a sheet). */
const BUTTON_COLUMN = 56;

export const frame = (top: number, bottom: number, mapHeight: number) => {
  // The margin above and below gives way before the map does.
  const spare = Math.floor((mapHeight - top - bottom - MIN_ROOM) / 2);
  const margin = Math.min(MARGIN, Math.max(0, spare));
  // The buttons sit at the logical end, which a right-to-left phone puts on the left.
  const end = bottom === 0 ? MARGIN : MARGIN + BUTTON_COLUMN;
  const [left, right] = I18nManager.isRTL ? [end, MARGIN] : [MARGIN, end];
  return {
    top: top + margin,
    // The camera's ViewPadding is physical, not a style (MapLibre's own keys), so the side is chosen above.
    // eslint-disable-next-line no-restricted-syntax
    left,
    // eslint-disable-next-line no-restricted-syntax
    right,
    bottom: bottom + margin,
  };
};

/** The height of a map that fills the page under the environment ribbon. */
export function usePageHeight() {
  return useWindowDimensions().height - useTopOffset();
}

/**
 * The camera's padding on a page with a sheet: above the sheet at peek and at half, so the route stays in view.
 * A full sheet, or one too tall to leave a usable map, leaves the map where it was.
 */
export function useFramePadding(topCover: number, sheetHeight: number, sheetIndex: 0 | 1 | 2 = 0) {
  const mapHeight = usePageHeight();
  // The height last framed. The first one is a guess, made before the sheet's summary is measured.
  const [measured, setMeasured] = useState(0);
  const fits = mapHeight - topCover - sheetHeight >= MIN_ROOM;
  if (sheetIndex !== 2 && fits && sheetHeight > 0 && sheetHeight !== measured) {
    setMeasured(sheetHeight);
  }
  return useMemo(() => frame(topCover, measured, mapHeight), [topCover, measured, mapHeight]);
}
