// The map's chips as text layers (07 §5.3, §6.4 as amended Wed 23 Dec 2026; B14b): a campus's short name by its
// pin and the time chips, in the map style's own Noto Sans (which holds accented Latin and Arabic) on a white chip
// image that stretches round the text. MapLibre picks the side with room. No native code and no image per text.
import type { LatLng } from './CousjMap';
import type { tokens } from '@cousj/design-tokens';

type MapColors = typeof tokens.color.map;

/** The stretched chip behind every chip's text (tools/markers). */
export const CHIP_IMAGE = 'mk-chip';
export const CHIP_LAYER_ID = 'cousj-chips';
export const CAMPUS_LABEL_LAYER_ID = 'cousj-campus-labels';

/** 07 §3.3: what is inside the map follows the text size up to this. */
const MAX_TEXT_SCALE = 1.5;
/** 07 §6.4 "Sizes": 12 at the default text size, the pill 24 dp high with 9 dp at its sides, a 6 dp margin. */
const TEXT_SIZE = 12;
// Named once, as route-layers' LINE_COLOR: the value is always a token (07 §3.1).
const TEXT_COLOR = 'text-color';
/** Top, right, bottom, left: from the text's box to the chip image's edge, its shadow margin included. */
const FIT_PADDING = [11, 15, 11, 15] as const;

export interface MapChip {
  at: LatLng;
  /** The app's own words and times, never a coordinate. */
  text: string;
  /** It names a request pin, whose badge is wider than a stop's marker (S0-104). */
  badge?: boolean;
}

export function chipFeatures(chips: readonly MapChip[]) {
  return {
    type: 'FeatureCollection' as const,
    features: chips
      .filter((chip) => chip.text.trim() !== '')
      .map((chip) => ({
        type: 'Feature' as const,
        properties: { text: chip.text, ...(chip.badge === true ? { badge: true } : {}) },
        geometry: { type: 'Point' as const, coordinates: [chip.at.lng, chip.at.lat] },
      })),
  };
}

function chipLayer(
  colors: MapColors,
  textScale: number,
  field: string,
  font: string,
  anchors: readonly string[],
  offset: number | readonly unknown[],
) {
  const scale = Math.min(textScale, MAX_TEXT_SCALE);
  return {
    type: 'symbol' as const,
    layout: {
      'text-field': ['get', field],
      'text-font': [font],
      'text-size': TEXT_SIZE * scale,
      // One line: a name never wraps inside its chip.
      'text-max-width': 40,
      'text-variable-anchor': anchors,
      'text-radial-offset': offset,
      'text-justify': 'auto',
      'icon-image': CHIP_IMAGE,
      'icon-text-fit': 'both',
      'icon-text-fit-padding': FIT_PADDING.map((side) => side * scale),
    },
    paint: { [TEXT_COLOR]: colors.label },
  };
}

/** A time chip: "07:44", "CST by 07:55", beside its stop. */
export function timeChipLayer(colors: MapColors, textScale: number) {
  const layer = chipLayer(
    colors,
    textScale,
    'text',
    'Noto Sans Bold',
    ['left', 'right', 'bottom', 'top'],
    // In ems, to the text: far enough that the pill clears a stop's marker, or a request pin's wider badge.
    ['case', ['has', 'badge'], 2.5, 1.9],
  );
  // A time is always drawn, over another if it must be (07 §6.4).
  const layout = { ...layer.layout, 'text-allow-overlap': true, 'icon-allow-overlap': true };
  return { ...layer, layout };
}

/** A campus's short name, under its pin where there is room, else beside it; it gives way to what is placed
 * before it. Not above: the pin's own block (cousj-campus-block) covers that side. */
export function campusChipLayer(colors: MapColors, textScale: number) {
  // Ems shrink with small text; the pin's block does not.
  const offset = 2.7 / Math.min(textScale, 1);
  return chipLayer(
    colors,
    textScale,
    'name',
    'Noto Sans Regular',
    ['top', 'left', 'right'],
    offset,
  );
}
