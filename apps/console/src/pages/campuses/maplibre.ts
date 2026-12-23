// The only file that touches MapLibre GL JS (ADR 0025). It is imported on demand, so the library, its stylesheet
// and the style load only on a campus page. The worker is a file of the console's own origin (`script-src
// 'self'`); tiles, glyphs and sprite come from our tiles host, which the CSP names (06 §6.2).
import mapColors from '@cousj/design-tokens/map-colors.json';
import {
  addProtocol,
  Map as GlMap,
  NavigationControl,
  setWorkerUrl,
  type FilterSpecification,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Protocol } from 'pmtiles';
import bundled from '../../../../mobile/assets/map/cousj-light.json';
import { filledStyle, type CampusShapes, type MapUrls } from './preview';

const SOURCE = 'campus';
const VIEW = { padding: 32, maxZoom: 16, animate: false };

let prepared = false;
function prepare() {
  if (prepared) return;
  prepared = true;
  setWorkerUrl(workerUrl);
  addProtocol('pmtiles', new Protocol().tile);
}

/** The bundled style with the campus drawn in it, so the shapes show even when the tiles do not load. */
function styleFor(urls: MapUrls, shapes: CampusShapes): StyleSpecification {
  const style = filledStyle(bundled as unknown as StyleSpecification, urls);
  const { overlay } = mapColors;
  const polygon: FilterSpecification = ['==', ['geometry-type'], 'Polygon'];
  style.sources[SOURCE] = { type: 'geojson', data: shapes.data };
  style.layers.push(
    {
      id: `${SOURCE}-fill`,
      type: 'fill',
      source: SOURCE,
      filter: polygon,
      paint: { 'fill-color': overlay.campusFill },
    },
    {
      id: `${SOURCE}-line`,
      type: 'line',
      source: SOURCE,
      filter: polygon,
      paint: { 'line-color': overlay.campusLine, 'line-width': 2 },
    },
    {
      id: `${SOURCE}-point`,
      type: 'circle',
      source: SOURCE,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-color': overlay.pinCampus,
        'circle-radius': 7,
        'circle-stroke-color': overlay.chip,
        'circle-stroke-width': 2,
      },
    },
  );
  return style;
}

export interface PreviewLabels {
  attribution: string;
  title: string;
  zoomIn: string;
  zoomOut: string;
}

export interface Preview {
  show(shapes: CampusShapes): void;
  close(): void;
}

/** Throws when the browser cannot draw (no WebGL). */
export function openPreview(
  container: HTMLElement,
  urls: MapUrls,
  shapes: CampusShapes,
  labels: PreviewLabels,
): Preview {
  prepare();
  const map = new GlMap({
    container,
    style: styleFor(urls, shapes),
    bounds: shapes.bounds,
    fitBoundsOptions: VIEW,
    // Read only: zoom, nothing else (S0-138).
    dragPan: false,
    dragRotate: false,
    touchPitch: false,
    boxZoom: false,
    // Around the centre: with no dragging, a zoom around the pointer would lose the campus off the map.
    doubleClickZoom: false,
    scrollZoom: { around: 'center' },
    touchZoomRotate: { around: 'center' },
    attributionControl: { compact: false, customAttribution: labels.attribution },
    locale: {
      'Map.Title': labels.title,
      'NavigationControl.ZoomIn': labels.zoomIn,
      'NavigationControl.ZoomOut': labels.zoomOut,
    },
  });
  map.keyboard.disable();
  map.getCanvas().tabIndex = -1;
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }));

  let latest = shapes;
  const redraw = () => void map.getSource<GeoJSONSource>(SOURCE)?.setData(latest.data);
  // A change made before the style loaded is drawn when it does.
  map.once('styledata', redraw);

  return {
    show(next) {
      latest = next;
      redraw();
      void map.fitBounds(next.bounds, VIEW);
    },
    close: () => map.remove(),
  };
}
