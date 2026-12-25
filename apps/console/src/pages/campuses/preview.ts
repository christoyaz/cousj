// The C07 map preview's pure rules (design 06 §9.7, S0-138): what is drawn for a point and an outline, the view
// that holds it, and the bundled map style filled from the public config (07 §6.5).
import type { GeoPolygon } from '@cousj/api-client';
import type { MapConfig } from '@cousj/schemas';

export type Position = [number, number];
export type Bounds = [Position, Position];

/** The fallback a campus with no outline gets (04's circle). */
const CIRCLE_M = 300;
const CIRCLE_STEPS = 64;
const METRES_PER_DEGREE = 111_195;

export interface CampusShapes {
  data: {
    type: 'FeatureCollection';
    features: {
      type: 'Feature';
      properties: Record<string, never>;
      geometry: GeoPolygon | { type: 'Point'; coordinates: Position };
    }[];
  };
  bounds: Bounds;
}

function circle([longitude, latitude]: Position): GeoPolygon {
  const east = METRES_PER_DEGREE * Math.cos((latitude * Math.PI) / 180);
  const ring = Array.from({ length: CIRCLE_STEPS }, (_, step): Position => {
    const angle = (2 * Math.PI * step) / CIRCLE_STEPS;
    return [
      longitude + (CIRCLE_M * Math.cos(angle)) / east,
      latitude + (CIRCLE_M * Math.sin(angle)) / METRES_PER_DEGREE,
    ];
  });
  return { type: 'Polygon', coordinates: [[...ring, ring[0] ?? [longitude, latitude]]] };
}

/** `outline`: null for none (the circle), undefined while the text is not a polygon (the point alone). */
export function campusShapes(
  point: Position,
  outline: GeoPolygon | null | undefined,
): CampusShapes {
  const area = outline === null ? circle(point) : outline;
  const corners: Position[] = [point, ...(area?.coordinates.flat() ?? [])];
  const longitudes = corners.map(([x]) => x);
  const latitudes = corners.map(([, y]) => y);
  return {
    data: {
      type: 'FeatureCollection',
      features: [
        ...(area === undefined ? [] : [area]),
        { type: 'Point' as const, coordinates: point },
      ].map((geometry) => ({ type: 'Feature' as const, properties: {}, geometry })),
    },
    bounds: [
      [Math.min(...longitudes), Math.min(...latitudes)],
      [Math.max(...longitudes), Math.max(...latitudes)],
    ],
  };
}

export interface MapUrls {
  tilesUrl: string;
  glyphsUrl: string;
  spriteUrl: string;
}

const PMTILES = 'pmtiles://';

/** A config URL the app would take too (apps/mobile/src/map/map-style.ts): http(s), a host, nothing to escape. */
function usable(url: string): boolean {
  const control = [...url].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);
  if (control || /["\\$\s]/.test(url)) return false;
  try {
    const { protocol, hostname } = new URL(url);
    return ['https:', 'http:'].includes(protocol) && hostname !== '';
  } catch {
    return false;
  }
}

/** Our own tiles only: the console's CSP allows no third party, so the public fallback draws nothing here. */
export function previewUrls(config: MapConfig | null): MapUrls | null {
  if (config?.source !== 'self') return null;
  const { tilesUrl, glyphsUrl, spriteUrl } = config;
  const archive = tilesUrl.startsWith(PMTILES) ? tilesUrl.slice(PMTILES.length) : tilesUrl;
  if (![archive, glyphsUrl, spriteUrl].every(usable)) return null;
  const trimmed = (url: string) => url.replace(/\/+$/, '');
  return {
    tilesUrl: trimmed(tilesUrl),
    glyphsUrl: trimmed(glyphsUrl),
    spriteUrl: trimmed(spriteUrl),
  };
}

interface Fillable {
  sources: Record<string, object>;
  glyphs?: unknown;
  sprite?: unknown;
}

/** A copy of the style with each placeholder replaced as a value, never spliced into its text. */
export function filledStyle<Style extends Fillable>(style: Style, urls: MapUrls): Style {
  const copy = structuredClone(style);
  for (const source of Object.values(copy.sources) as { url?: unknown }[]) {
    if (source.url === 'cousj-config://map.tiles_url') source.url = urls.tilesUrl;
  }
  if (typeof copy.glyphs === 'string') {
    const prefix = 'cousj-config://map.glyphs_url/';
    if (copy.glyphs.startsWith(prefix)) {
      copy.glyphs = `${urls.glyphsUrl}/${copy.glyphs.slice(prefix.length)}`;
    }
  }
  if (copy.sprite === 'cousj-config://map.sprite_url') copy.sprite = urls.spriteUrl;
  return copy;
}
