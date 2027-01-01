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
 * The camera's padding on a page with a sheet: above the sheet as first measured. Later drags of the sheet leave
 * the map where it is; the fit button frames above the sheet as it stands.
 */
export function useFramePadding(topCover: number, sheetHeight: number, sheetIndex: 0 | 1 | 2 = 0) {
  // The closed sheet is followed: its first height is a guess, made before its summary is measured. A raised
  // sheet leaves the map where it is, and a full one leaves no map to frame.
  const [measured, setMeasured] = useState(0);
  const follows = sheetIndex === 0 || (sheetIndex === 1 && measured === 0);
  if (follows && sheetHeight > 0 && sheetHeight !== measured) setMeasured(sheetHeight);
  return useMemo(() => frame(topCover, measured), [topCover, measured]);
}
