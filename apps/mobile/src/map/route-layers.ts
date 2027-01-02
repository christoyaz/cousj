// The route map's overlay layers (07 §6.4; §5.3 RouteLine, CampusMarker, StopMarker, DepartureMarker,
// MyPickupMarker; 05 §4.9; B14b part D), as plain data: the GeoJSON each source holds and each layer's paint and
// layout, so RouteMap only stacks them. Bottom to top: the route on its white casing (item 3), the trip's one
// campus, never clustered (item 5: its pin always draws, with no collision box of its own, and an invisible
// 30 x 40 box above it drops the base labels under it), then the numbered stops, the departure and my pickup
// last (item 7: always drawn, each claiming its space). Widths are `size.mapRoute`, linear from z10 to z16.
// The images are named here and registered by RouteMap from marker-images.ts (part E); the chip helper for the
// numbered stops (07 §6.4 "Chip images"), the campus label chip, the time chips, the label barrier and the live
// car come in later parts. A coordinate is never logged (CLAUDE.md).
import type { tokens } from '@cousj/design-tokens';
import type { LatLng } from './CousjMap';

type MapColors = typeof tokens.color.map;
type RouteSizes = typeof tokens.size.mapRoute;
type Position = [lng: number, lat: number];

/** West, south, east, north (MapLibre's `LngLatBounds`). */
export type GeoBounds = readonly [west: number, south: number, east: number, north: number];

export const ROUTE_LAYER_IDS = [
  'cousj-route-casing',
  'cousj-route',
  'cousj-campus-pins',
  'cousj-campus-block',
  'cousj-stops',
  'cousj-departure-pin',
  'cousj-my-pickup-pin',
] as const;
export type RouteLayerId = (typeof ROUTE_LAYER_IDS)[number];

/** The style image ids the layers name (07 §6.4 "Marker images"; map-lab's ids). */
export const MARKER_IMAGE = {
  departure: 'mk-start',
  request: 'mk-request',
  mine: 'mk-pickup',
  campus: 'mk-campus',
  campusBlock: 'mk-campus-block',
  /** A numbered stop; the viewer's own in the teal "you" variant. */
  stop: (n: number, mine: boolean) => (mine ? `mk-stop-you-${n}` : `mk-stop-${n}`),
} as const;

/**
 * A teardrop image has a transparent margin for its shadow below the tip (tools/markers/markers.ts), so with
 * `icon-anchor: bottom` the layer shifts it down by this many dp to put the tip on the point. A test keeps it
 * equal to the generator's number.
 */
export const PIN_TIP_OFFSET = 7;

export type MarkerKind = 'departure' | 'stop' | 'mine';

/** A rider's stop the viewer may see as a numbered marker, in route order (07 §5.3 StopMarker). */
export interface RouteStop {
  at: LatLng;
  n: number;
  /** The viewer's own stop among the numbered ones. */
  mine?: boolean;
}

export interface MarkerInput {
  departure?: LatLng;
  stops: readonly RouteStop[];
  /** The viewer's own pickup or drop-off pin. */
  myStop?: LatLng;
}

export interface TripCampus {
  at: LatLng;
  /** `campuses.code`. */
  code: string;
  /** `campuses.short_name`, written by the pin when given. */
  shortName?: string;
}

interface Collection<G, P> {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: P; geometry: G }[];
}
type PointGeometry = { type: 'Point'; coordinates: Position };
type LineGeometry = { type: 'LineString'; coordinates: Position[] };

/** [lng, lat] of a point on the map; a point off the map is refused, never drawn somewhere wrong. */
function position({ lat, lng }: LatLng): Position {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new RangeError('route map: a point is off the map');
  }
  return [lng, lat];
}

const point = (at: LatLng): PointGeometry => ({ type: 'Point', coordinates: position(at) });

export function routeFeatures(
  route: readonly LatLng[] | null,
): Collection<LineGeometry, Record<string, never>> {
  const coordinates = (route ?? []).map(position);
  return {
    type: 'FeatureCollection',
    features:
      coordinates.length < 2
        ? []
        : [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }],
  };
}

/**
 * A route cut in pieces (B33 part 2d cuts each rider's stop circle out of what a viewer who is not the driver
 * reads): one line per piece, never a chord across a gap. A piece of fewer than two points draws nothing.
 */
export function routePartsFeatures(
  parts: readonly (readonly LatLng[])[],
): Collection<LineGeometry, Record<string, never>> {
  return {
    type: 'FeatureCollection',
    features: parts
      .map((part) => part.map(position))
      .filter((coordinates) => coordinates.length >= 2)
      .map((coordinates) => ({
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates },
      })),
  };
}

export function campusFeatures(
  campus: TripCampus,
): Collection<PointGeometry, { code: string; name?: string }> {
  const { code, shortName: name } = campus;
  const properties = name === undefined ? { code } : { code, name };
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties, geometry: point(campus.at) }],
  };
}

export function markerFeatures({
  departure,
  stops,
  myStop,
}: MarkerInput): Collection<PointGeometry, { kind: MarkerKind; icon: string }> {
  const marker = (kind: MarkerKind, icon: string, at: LatLng) => ({
    type: 'Feature' as const,
    properties: { kind, icon },
    geometry: point(at),
  });
  return {
    type: 'FeatureCollection',
    features: [
      ...(departure ? [marker('departure', MARKER_IMAGE.departure, departure)] : []),
      ...stops.map((s) => marker('stop', MARKER_IMAGE.stop(s.n, s.mine === true), s.at)),
      ...(myStop ? [marker('mine', MARKER_IMAGE.mine, myStop)] : []),
    ],
  };
}

/** The box around every point drawn, or null when there is none. */
export function routeBounds(points: readonly (LatLng | undefined)[]): GeoBounds | null {
  const drawn = points.filter((p): p is LatLng => p !== undefined).map(position);
  if (drawn.length === 0) return null;
  const lngs = drawn.map(([lng]) => lng);
  const lats = drawn.map(([, lat]) => lat);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}

type Expression = readonly unknown[];
export type RouteLayerStyle =
  | {
      type: 'line';
      layout: { 'line-cap': 'round'; 'line-join': 'round' };
      paint: { 'line-color': string; 'line-width': Expression };
    }
  | {
      type: 'symbol';
      filter?: Expression;
      layout: {
        'icon-image': string | Expression;
        'icon-anchor': 'center' | 'bottom';
        'icon-offset'?: readonly [x: number, y: number];
        'icon-size'?: number;
        'icon-allow-overlap': true;
        'icon-ignore-placement': boolean;
      };
    };

const byZoom = (z10: number, z16: number): Expression => [
  'interpolate',
  ['linear'],
  ['zoom'],
  10,
  z10,
  16,
  z16,
];
const ROUND = { 'line-cap': 'round', 'line-join': 'round' } as const;
// The paint key, named once: the app's colour rule reads a quoted key ending in "color" as a colour literal,
// while the value here is always a token (07 §3.1).
const LINE_COLOR = 'line-color';

function symbol(
  icon: string | Expression,
  anchor: 'center' | 'bottom',
  ignorePlacement: boolean,
  kind?: MarkerKind,
  size?: number,
): RouteLayerStyle {
  return {
    type: 'symbol',
    ...(kind ? { filter: ['==', ['get', 'kind'], kind] } : {}),
    layout: {
      'icon-image': icon,
      'icon-anchor': anchor,
      ...(size === undefined ? {} : { 'icon-size': size }),
      // the teardrops' tip is above the image's bottom edge (PIN_TIP_OFFSET); a circle is centred
      ...(anchor === 'bottom' && icon !== MARKER_IMAGE.campusBlock
        ? { 'icon-offset': [0, PIN_TIP_OFFSET] as const }
        : {}),
      'icon-allow-overlap': true,
      'icon-ignore-placement': ignorePlacement,
    },
  };
}

export function routeLayerStyles(
  colors: MapColors,
  sizes: RouteSizes,
  textScale = 1,
): Record<RouteLayerId, RouteLayerStyle> {
  return {
    'cousj-route-casing': {
      type: 'line',
      layout: ROUND,
      paint: {
        [LINE_COLOR]: colors.routeCasing,
        'line-width': byZoom(sizes.casingZ10, sizes.casingZ16),
      },
    },
    'cousj-route': {
      type: 'line',
      layout: ROUND,
      paint: { [LINE_COLOR]: colors.route, 'line-width': byZoom(sizes.lineZ10, sizes.lineZ16) },
    },
    'cousj-campus-pins': symbol(MARKER_IMAGE.campus, 'bottom', true),
    'cousj-campus-block': symbol(MARKER_IMAGE.campusBlock, 'bottom', false),
    // A numbered stop follows the text size, as far as anything inside the map does (07 §3.3: 1.5).
    'cousj-stops': symbol(['get', 'icon'], 'center', false, 'stop', Math.min(textScale, 1.5)),
    'cousj-departure-pin': symbol(['get', 'icon'], 'center', false, 'departure'),
    'cousj-my-pickup-pin': symbol(['get', 'icon'], 'bottom', false, 'mine'),
  };
}
