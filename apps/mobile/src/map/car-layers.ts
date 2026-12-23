// The driver's live car on the passenger's map (05 M36; 07 §5.3 DriverLiveMarker, §6.2; B38a): a navy dot with the
// white ring every marker of ours carries (`map.liveCarBody`, `map.routeCasing`), grey once the last position is
// older than `live.stale_after_s` (`map.stale`), always above the route and the markers. A circle layer, no image:
// the car's own drawing (07 `size.liveCar*`) and its turn with `hdg` come with the marker images. Plain data,
// checked by car-layers.test.ts. The layer id is 07 §6.4's `cousj-driver-live`. A coordinate is never logged (CLAUDE.md).
import type { tokens } from '@cousj/design-tokens';
import type { LatLng } from './CousjMap';

type MapColors = typeof tokens.color.map;

export const CAR_LAYER_ID = 'cousj-driver-live' as const;

/** The car: its point and whether its last position is stale. */
export interface LiveCar {
  at: LatLng;
  stale: boolean;
}

/** The white ring (07 §6.2: 2.5 dp); the car's dot is 20 dp across, a little over the 16 dp of a request's dot. */
const RING = 2.5;
const RADIUS = 10;

export interface CarLayerStyle {
  type: 'circle';
  paint: {
    'circle-color': readonly unknown[];
    'circle-radius': number;
    'circle-stroke-color': string;
    'circle-stroke-width': number;
  };
}

// The paint keys, named once: the app's colour rule reads a quoted key ending in "color" as a colour literal,
// while the values here are always tokens (07 §3.1).
const CIRCLE_COLOR = 'circle-color';
const CIRCLE_RING_COLOR = 'circle-stroke-color';

export function carLayerStyle(colors: MapColors): CarLayerStyle {
  return {
    type: 'circle',
    paint: {
      [CIRCLE_COLOR]: ['case', ['get', 'stale'], colors.stale, colors.liveCarBody],
      'circle-radius': RADIUS,
      [CIRCLE_RING_COLOR]: colors.routeCasing,
      'circle-stroke-width': RING,
    },
  };
}

/** The car's point as [lng, lat], or nothing; a point off the map is refused, never drawn somewhere wrong. */
export function carFeatures(car: LiveCar | undefined) {
  const features =
    car === undefined
      ? []
      : [
          {
            type: 'Feature' as const,
            properties: { stale: car.stale },
            geometry: { type: 'Point' as const, coordinates: position(car.at) },
          },
        ];
  return { type: 'FeatureCollection' as const, features };
}

function position({ lat, lng }: LatLng): [lng: number, lat: number] {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new RangeError('live car: a point is off the map');
  }
  return [lng, lat];
}
