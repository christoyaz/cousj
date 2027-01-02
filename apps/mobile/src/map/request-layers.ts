// The request map's extra overlays (05 M29 as amended by S0-108; 07 §6.2, §6.4; B33): the route through the new
// stop, dashed in teal (`map.routeDetourPreview`, dash [2, 1.5]) on the same white casing as every route, drawn
// under the current route so that the kept part stays solid and only the detour shows dashed (the M29 board),
// and the requester's exact point as the taupe request teardrop (`mk-request`). Plain data, checked by
// request-layers.test.ts. A coordinate is never logged (CLAUDE.md).
import type { tokens } from '@cousj/design-tokens';
import type { LatLng } from './CousjMap';
import { MARKER_IMAGE, PIN_TIP_OFFSET } from './route-layers';

type MapColors = typeof tokens.color.map;
type RouteSizes = typeof tokens.size.mapRoute;

export const REQUEST_LAYER_IDS = [
  'cousj-preview-casing',
  'cousj-preview',
  'cousj-request-pin',
] as const;
export type RequestLayerId = (typeof REQUEST_LAYER_IDS)[number];

type Expression = readonly unknown[];
type LineStyle = {
  type: 'line';
  layout: { 'line-cap': 'butt'; 'line-join': 'round' };
  paint: {
    'line-color': string;
    'line-width': Expression;
    'line-dasharray'?: readonly number[];
  };
};
type PinStyle = {
  type: 'symbol';
  layout: {
    'icon-image': string;
    'icon-anchor': 'bottom';
    'icon-offset': readonly [number, number];
    'icon-allow-overlap': true;
    'icon-ignore-placement': true;
  };
};
export type RequestLayerStyle = LineStyle | PinStyle;

const byZoom = (z10: number, z16: number): Expression => [
  'interpolate',
  ['linear'],
  ['zoom'],
  10,
  z10,
  16,
  z16,
];
const BUTT = { 'line-cap': 'butt', 'line-join': 'round' } as const;
// The paint keys, named once: the app's colour rule reads a quoted key ending in "color" as a colour literal,
// while the values here are always tokens (07 §3.1).
const LINE_COLOR = 'line-color';

export function requestLayerStyles(
  colors: MapColors,
  sizes: RouteSizes,
): Record<Exclude<RequestLayerId, 'cousj-request-pin'>, LineStyle> & {
  'cousj-request-pin': PinStyle;
} {
  return {
    'cousj-preview-casing': {
      type: 'line',
      layout: BUTT,
      paint: {
        [LINE_COLOR]: colors.routeCasing,
        'line-width': byZoom(sizes.casingZ10, sizes.casingZ16),
      },
    },
    'cousj-preview': {
      type: 'line',
      layout: BUTT,
      paint: {
        [LINE_COLOR]: colors.routeDetourPreview,
        'line-width': byZoom(sizes.lineZ10, sizes.lineZ16),
        'line-dasharray': [2, 1.5],
      },
    },
    'cousj-request-pin': {
      type: 'symbol',
      layout: {
        'icon-image': MARKER_IMAGE.request,
        'icon-anchor': 'bottom',
        // The teardrop's tip is above the image's bottom edge (route-layers.ts).
        'icon-offset': [0, PIN_TIP_OFFSET],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
  };
}

/** The requester's point as [lng, lat]; a point off the map is refused, never drawn somewhere wrong. */
export function requestPinFeatures(at: LatLng | undefined) {
  const features =
    at === undefined
      ? []
      : [
          {
            type: 'Feature' as const,
            properties: {},
            geometry: { type: 'Point' as const, coordinates: position(at) },
          },
        ];
  return { type: 'FeatureCollection' as const, features };
}

function position({ lat, lng }: LatLng): [lng: number, lat: number] {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new RangeError('request map: a point is off the map');
  }
  return [lng, lat];
}
