// Home's default camera (04 §4.5): which part of the map the first frame shows. Pure functions: nothing here reads
// a position, stores one or logs one. A member's point is rounded to 2 decimals (about 1.1 km) before it is
// framed, so the view shows the member's area and the nearest campus without pointing at a door; the framing zoom
// stays inside 9 to 13 [I], and the camera's centre and zoom are never sent anywhere.
import type { ViewPadding } from '@maplibre/maplibre-react-native';
import type { LatLng } from './CousjMap';

export const HOME_ZOOM_MIN = 9;
export const HOME_ZOOM_MAX = 13;
/** MapLibre's tile size: the world is 512 * 2^zoom px wide. */
const TILE_PX = 512;

/** The point rounded to 2 decimals (04 §4.5 rules 1 and 2). */
export function roundArea({ lat, lng }: LatLng): LatLng {
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
}

const rad = Math.PI / 180;

/** The campus closest to a point (great circle), or null when there is none. */
export function nearestCampus<T extends { at: LatLng }>(
  from: LatLng,
  campuses: readonly T[],
): T | null {
  const metric = (to: LatLng) => {
    const dLat = (to.lat - from.lat) * rad;
    const dLng = (to.lng - from.lng) * rad;
    return (
      Math.sin(dLat / 2) ** 2 +
      Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin(dLng / 2) ** 2
    );
  };
  let best: T | null = null;
  let bestMetric = Infinity;
  for (const campus of campuses) {
    const m = metric(campus.at);
    if (m < bestMetric) {
      best = campus;
      bestMetric = m;
    }
  }
  return best;
}

const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * rad) / 2));

/** The centre and zoom that show every point inside the part of the viewport the padding leaves free. */
export function fitFrame(
  points: readonly LatLng[],
  viewport: { width: number; height: number },
  padding: Required<ViewPadding>,
): { center: LatLng; zoom: number } {
  const lngs = points.map((p) => p.lng);
  const ys = points.map((p) => mercator(p.lat));
  const [west, east] = [Math.min(...lngs), Math.max(...lngs)];
  const [south, north] = [Math.min(...ys), Math.max(...ys)];
  const midY = (south + north) / 2;
  const center = {
    lat: (2 * Math.atan(Math.exp(midY)) - Math.PI / 2) / rad,
    lng: (west + east) / 2,
  };
  // The share of the world's width and height the points span, against the pixels left free for them.
  const free = {
    width: Math.max(1, viewport.width - padding.left - padding.right),
    height: Math.max(1, viewport.height - padding.top - padding.bottom),
  };
  const zoomFor = (pixels: number, share: number) =>
    share <= 0 ? Infinity : Math.log2(pixels / TILE_PX / share);
  const zoom = Math.min(
    zoomFor(free.width, (east - west) / 360),
    zoomFor(free.height, (north - south) / (2 * Math.PI)),
  );
  return { center, zoom: Math.min(HOME_ZOOM_MAX, Math.max(HOME_ZOOM_MIN, zoom)) };
}

/** What Home frames besides the campuses (04 §4.5 rules 1 and 2): the member's rounded area and the campus beside it. */
export interface HomeFocus {
  area: LatLng;
  campus: LatLng;
}
