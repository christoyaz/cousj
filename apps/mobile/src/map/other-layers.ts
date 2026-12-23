// The other drivers on Search results (07 §5.3, §6.4): their routes grey under the selected one, a hollow circle
// at each one's end away from the campus, and a chip in the grey chip ink. Plain data and layer styles.
import type { tokens } from '@cousj/design-tokens';
import type { LatLng } from './CousjMap';
import { timeChipLayer } from './chip-layers';
import { routeLayerStyles, routePartsFeatures } from './route-layers';

type MapColors = typeof tokens.color.map;
type RouteSizes = typeof tokens.size.mapRoute;

export const OTHER_IMAGE = 'mk-other';
export const OTHER_LAYER_IDS = {
  casing: 'cousj-other-casing',
  line: 'cousj-other-route',
  starts: 'cousj-other-starts',
  chips: 'cousj-other-chips',
} as const;

export interface OtherRoute {
  at: LatLng;
  parts: readonly (readonly LatLng[])[];
  /** The app's own words and a time; left out, no chip is drawn. */
  text?: string;
}

export function otherLineFeatures(others: readonly OtherRoute[]) {
  return routePartsFeatures(others.flatMap((other) => other.parts));
}

export function otherPointFeatures(others: readonly OtherRoute[]) {
  return {
    type: 'FeatureCollection' as const,
    features: others.map((other) => ({
      type: 'Feature' as const,
      properties: other.text === undefined ? {} : { text: other.text },
      geometry: { type: 'Point' as const, coordinates: [other.at.lng, other.at.lat] },
    })),
  };
}

const LINE_COLOR = 'line-color';
const TEXT_COLOR = 'text-color';

export function otherLayers(colors: MapColors, sizes: RouteSizes, textScale: number) {
  const route = routeLayerStyles(colors, sizes);
  const line = route['cousj-route'] as Extract<(typeof route)['cousj-route'], { type: 'line' }>;
  return {
    casing: route['cousj-route-casing'],
    line: { ...line, paint: { ...line.paint, [LINE_COLOR]: colors.routeAlt } },
    starts: {
      type: 'symbol' as const,
      layout: { 'icon-image': OTHER_IMAGE, 'icon-allow-overlap': true },
    },
    chips: {
      ...timeChipLayer(colors, textScale),
      paint: { [TEXT_COLOR]: colors.labelAlt },
      filter: ['has', 'text'] as const,
    },
  };
}
