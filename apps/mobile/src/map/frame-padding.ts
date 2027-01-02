// The camera's padding for a route map under a sheet (05 §4.9; issue 1418, publish-pin-7).
import { useMemo, useState } from 'react';

/** Room kept around the drawn trip, in dp. */
const MARGIN = 48;

export const frame = (top: number, bottom: number) => ({
  top: top + MARGIN,
  // The camera's ViewPadding is physical, not a style (MapLibre's own keys): equal on both sides, so no
  // right-to-left flip is lost.
  // eslint-disable-next-line no-restricted-syntax
  left: MARGIN,
  // eslint-disable-next-line no-restricted-syntax
  right: MARGIN,
  bottom: bottom + MARGIN,
});

/**
 * The camera's padding on a page with a sheet: above the sheet at peek and at half, so the route stays in view.
 * A full sheet leaves no map to frame, so the map stays where it was.
 */
export function useFramePadding(topCover: number, sheetHeight: number, sheetIndex: 0 | 1 | 2 = 0) {
  // The height last framed. The first one is a guess, made before the sheet's summary is measured.
  const [measured, setMeasured] = useState(0);
  if (sheetIndex !== 2 && sheetHeight > 0 && sheetHeight !== measured) setMeasured(sheetHeight);
  return useMemo(() => frame(topCover, measured), [topCover, measured]);
}
