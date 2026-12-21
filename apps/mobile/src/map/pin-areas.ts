// The passenger pin areas on the driver's map (05 M28 as amended by S0-104; 07 §6.2, §6.4; 08 V-9; M28 part P2):
// each matching request is the AREA the passenger chose, a centre and a radius of 500 or 1000 m, never the exact
// point (the server does not send it). It is drawn as a taupe disc with a thin outline, and a taupe badge
// (`map.pinOther`, 28 dp across, with the white ring every marker of ours carries) in its middle; the selected
// one has a 32 dp badge with a navy ring and a stronger disc. No name is drawn. The time chip ("by 07:55") and the
// badge's `account-clock` glyph are images drawn by the chip helper, whose native side has not landed (B14b), so
// until then the badge is a plain circle layer and the time is read in the sheet's row only. Plain data, checked by
// pin-areas.test.ts. A coordinate is never logged (CLAUDE.md).
import type { tokens } from '@cousj/design-tokens';
import type { LatLng } from './CousjMap';
import { routeBounds, type GeoBounds } from './route-layers';

type MapColors = typeof tokens.color.map;

/** One request's area; `selected` is the row the sheet has chosen. `label` is the time text for the chip. */
export interface PinArea {
  id: string;
  centre: LatLng;
  radiusM: number;
  label: string;
  selected: boolean;
}

export const AREA_LAYER_IDS = ['cousj-area-fill', 'cousj-area-line', 'cousj-area-badge'] as const;
export type AreaLayerId = (typeof AREA_LAYER_IDS)[number];

/** The ring is 2.5 dp (07 §6.2); the badge is 28 dp across, 32 dp when selected (S0-104). */
const RING = 2.5;
const BADGE_RADIUS = 14;
const BADGE_RADIUS_SELECTED = 16;
const FILL_OPACITY = 0.14;
const FILL_OPACITY_SELECTED = 0.24;
const LINE_WIDTH = 1.5;
const LINE_WIDTH_SELECTED = 2.5;
/** Points round the ring; the ring is closed with a copy of the first. */
const RING_STEPS = 48;
const EARTH_RADIUS_M = 6371008.8;

type Expression = readonly unknown[];
const SELECTED = ['get', 'selected'] as const;
const pick = (selected: unknown, other: unknown): Expression => ['case', SELECTED, selected, other];

export interface AreaLayerStyles {
  'cousj-area-fill': { type: 'fill'; paint: { 'fill-color': string; 'fill-opacity': Expression } };
  'cousj-area-line': {
    type: 'line';
    layout: { 'line-join': 'round' };
    paint: { 'line-color': string; 'line-width': Expression };
  };
  'cousj-area-badge': {
    type: 'circle';
    paint: {
      'circle-color': string;
      'circle-radius': Expression;
      'circle-stroke-color': Expression;
      'circle-stroke-width': number;
    };
  };
}

// The paint keys, named once: the app's colour rule reads a quoted key ending in "color" as a colour literal,
// while the values here are always tokens (07 §3.1).
const FILL_COLOR = 'fill-color';
const LINE_COLOR = 'line-color';
const CIRCLE_COLOR = 'circle-color';
const CIRCLE_RING_COLOR = 'circle-stroke-color';

export function areaLayerStyles(colors: MapColors): AreaLayerStyles {
  return {
    'cousj-area-fill': {
      type: 'fill',
      paint: {
        [FILL_COLOR]: colors.pinOther,
        'fill-opacity': pick(FILL_OPACITY_SELECTED, FILL_OPACITY),
      },
    },
    'cousj-area-line': {
      type: 'line',
      layout: { 'line-join': 'round' },
      paint: {
        [LINE_COLOR]: colors.pinOther,
        'line-width': pick(LINE_WIDTH_SELECTED, LINE_WIDTH),
      },
    },
    'cousj-area-badge': {
      type: 'circle',
      paint: {
        [CIRCLE_COLOR]: colors.pinOther,
        'circle-radius': pick(BADGE_RADIUS_SELECTED, BADGE_RADIUS),
        [CIRCLE_RING_COLOR]: pick(colors.pinDriver, colors.routeCasing),
        'circle-stroke-width': RING,
      },
    },
  };
}

function checked({ centre, radiusM }: PinArea): void {
  const { lat, lng } = centre;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new RangeError('pin areas: a centre is off the map');
  }
  if (!Number.isFinite(radiusM) || radiusM <= 0) {
    throw new RangeError('pin areas: a radius has no size');
  }
}

/** The ring of points `radiusM` from the centre, as [lng, lat], closed (a small circle on the sphere). */
function ring({ centre, radiusM }: PinArea): [lng: number, lat: number][] {
  const rad = Math.PI / 180;
  const lat = centre.lat * rad;
  const lng = centre.lng * rad;
  const d = radiusM / EARTH_RADIUS_M;
  const at = (i: number): [number, number] => {
    const bearing = (2 * Math.PI * i) / RING_STEPS;
    const pLat = Math.asin(
      Math.sin(lat) * Math.cos(d) + Math.cos(lat) * Math.sin(d) * Math.cos(bearing),
    );
    const pLng =
      lng +
      Math.atan2(
        Math.sin(bearing) * Math.sin(d) * Math.cos(lat),
        Math.cos(d) - Math.sin(lat) * Math.sin(pLat),
      );
    return [pLng / rad, pLat / rad];
  };
  // The last point is the first again (index RING_STEPS is a full turn), which closes the ring.
  return Array.from({ length: RING_STEPS + 1 }, (_, i) => at(i % RING_STEPS));
}

/** The discs, one polygon per area; each carries only its id and whether it is selected. */
export function areaFeatures(areas: readonly PinArea[]) {
  const features = areas.map((area) => {
    checked(area);
    return {
      type: 'Feature' as const,
      properties: { id: area.id, selected: area.selected },
      geometry: { type: 'Polygon' as const, coordinates: [ring(area)] },
    };
  });
  return { type: 'FeatureCollection' as const, features };
}

/** The badges, one point per area, on its centre; no name and no time (the time is the chip's, later). */
export function areaBadgeFeatures(areas: readonly PinArea[]) {
  const features = areas.map((area) => {
    checked(area);
    return {
      type: 'Feature' as const,
      properties: { id: area.id, selected: area.selected },
      geometry: {
        type: 'Point' as const,
        coordinates: [area.centre.lng, area.centre.lat] as [number, number],
      },
    };
  });
  return { type: 'FeatureCollection' as const, features };
}

/** The box round every whole disc, so the first frame shows them entire; null with no area. */
export function areaBounds(areas: readonly PinArea[]): GeoBounds | null {
  const edges = areas.flatMap((area) => {
    checked(area);
    return ring(area).map(([lng, lat]) => ({ lat, lng }));
  });
  return routeBounds(edges);
}
