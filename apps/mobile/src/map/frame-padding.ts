// The camera's padding for a route map under a sheet (05 §4.9; issue 1418, publish-pin-7).
import { useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';

/** Room kept around the drawn trip, in dp. */
const MARGIN = 48;
/** Half height is half the screen: a peek stays under this share of it. */
const PEEK_SHARE = 0.45;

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
export function useFramePadding(topCover: number, sheetHeight: number) {
  // The sheet's first report is a guess, made before its summary is measured: every height that leaves most of
  // the page free (a peek) is followed, a taller one (half, full) is not.
  const page = useWindowDimensions().height;
  const [measured, setMeasured] = useState(sheetHeight);
  const peek = sheetHeight < page * PEEK_SHARE;
  if (sheetHeight > 0 && sheetHeight !== measured && (measured === 0 || peek)) {
    setMeasured(sheetHeight);
  }
  return useMemo(() => frame(topCover, measured), [topCover, measured]);
}
