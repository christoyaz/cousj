// RouteMap (05 §4.4, §4.9; 07 §5.3, §6.4; B14b part D): CousjMap with a trip drawn on it, for the trip detail,
// the trip day and the driver's screens. Three GeoJSON sources, always mounted (empty when there is nothing to
// draw), so their layers keep 07 §6.4's order when a stop appears later: the route on its white casing, the
// trip's campus, then the numbered stops, the departure and my pickup (route-layers.ts), with the marker
// images they name registered first (marker-images.ts). M29's driver adds two sources only when asked for
// (request-layers.ts): the route through a new stop dashed above the current route, and the requester's dot. M28's driver adds the
// passengers' request AREAS (pin-areas.ts): a disc under the route and a badge above the markers for each, never the
// exact point (08 V-9). It opens framed on
// everything it draws, once, inside the padding the screen's sheet leaves free (mount it with the route, or
// give it a new key, to frame a route that arrives later). Like every map it is hidden from
// screen readers: the screen's StopList beside it says the same (05 §4.9). It never asks for the position.
// A caller passes only what the viewer may see: before acceptance another rider's stop is an approximate area
// (07 StopArea, S0-95), never a numbered marker, so it is not a `stops` entry (05 P3).
import {
  GeoJSONSource,
  Images,
  Layer,
  type LayerProps,
  type PressEventWithFeatures,
  type ViewPadding,
} from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';
import type { NativeSyntheticEvent } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { CousjMap, type LatLng } from './CousjMap';
import { MARKER_IMAGES } from './marker-images';
import {
  AREA_LAYER_IDS,
  areaBadgeFeatures,
  areaBounds,
  areaFeatures,
  areaLayerStyles,
  type AreaLayerId,
  type PinArea,
} from './pin-areas';
import { stopChipRequest, type ChipColours } from './chip-render';
import { useChipImages, useChipScale } from './useChipImages';
import { CAR_LAYER_ID, carFeatures, carLayerStyle, type LiveCar } from './car-layers';
import type { MapLocationPorts } from './map-location';
import type { MapUrls } from './map-style';
import {
  ROUTE_LAYER_IDS,
  MARKER_IMAGE,
  type RouteLayerId,
  type RouteLayerStyle,
  type RouteStop,
  type TripCampus,
  campusFeatures,
  markerFeatures,
  routeBounds,
  routeFeatures,
  routeLayerStyles,
  routePartsFeatures,
} from './route-layers';
import {
  REQUEST_LAYER_IDS,
  requestLayerStyles,
  requestPinFeatures,
  type RequestLayerId,
  type RequestLayerStyle,
} from './request-layers';

const NO_STOPS: readonly RouteStop[] = [];
const NO_AREAS: readonly PinArea[] = [];

export interface RouteMapProps {
  /** The driver's planned route, in order; null while it is not known. */
  route: readonly LatLng[] | null;
  /** The route cut in pieces, each drawn as its own line; used in place of `route` when given. */
  routeParts?: readonly (readonly LatLng[])[];
  /** The driver's departure point. */
  departure?: LatLng;
  /** The numbered stops the viewer may see, in route order. */
  stops?: readonly RouteStop[];
  /** The viewer's own pickup or drop-off pin. */
  myStop?: LatLng;
  /** The route through a request's new stop, drawn dashed beside the current route (M29, S0-108). */
  previewRoute?: readonly LatLng[];
  /** A request's exact point, for the driver answering it (M29); never another rider's point elsewhere. */
  requestPin?: LatLng;
  /**
   * The passenger requests the driver is choosing among (M28), each as the area the passenger chose, never the exact
   * point (08 V-9): a disc and a badge, the selected one larger with a navy ring. Left out, none is drawn. Pass a
   * memoized array: a new one each render rebuilds every ring.
   */
  requestAreas?: readonly PinArea[];
  /** A tap on an area's badge or disc: the area's id. */
  onSelectArea?: (id: string) => void;
  /**
   * The driver's live car (M36, B38a): grey when stale. Its source is mounted last, so it draws above the rest; a source that first mounts after it (a preview, a pin, a badge) would draw above it. The frame never follows it
   * (a frame that moved with every position would fight the passenger's own panning). Left out, none is drawn.
   * Pass a memoized object: a new one each render rebuilds the source.
   */
  car?: LiveCar;
  /** The trip's one campus. */
  campus: TripCampus;
  padding?: ViewPadding;
  attributionBottom?: number;
  urls?: MapUrls;
  locationPorts?: MapLocationPorts;
  testID?: string;
}

const SOURCE_OF: Record<RouteLayerId, 'cousj-route' | 'cousj-campus' | 'cousj-markers'> = {
  'cousj-route-casing': 'cousj-route',
  'cousj-route': 'cousj-route',
  'cousj-campus-pins': 'cousj-campus',
  'cousj-campus-block': 'cousj-campus',
  'cousj-stops': 'cousj-markers',
  'cousj-departure-pin': 'cousj-markers',
  'cousj-my-pickup-pin': 'cousj-markers',
};

const REQUEST_SOURCE_OF: Record<RequestLayerId, 'cousj-preview' | 'cousj-request-pin'> = {
  'cousj-preview-casing': 'cousj-preview',
  'cousj-preview': 'cousj-preview',
  'cousj-request-pin': 'cousj-request-pin',
};

const AREA_SOURCE_OF: Record<AreaLayerId, 'cousj-areas' | 'cousj-area-badges'> = {
  'cousj-area-fill': 'cousj-areas',
  'cousj-area-line': 'cousj-areas',
  'cousj-area-badge': 'cousj-area-badges',
};

function areaLayersOf(source: string, styles: ReturnType<typeof areaLayerStyles>) {
  return AREA_LAYER_IDS.filter((id) => AREA_SOURCE_OF[id] === source).map((id) => (
    <Layer key={id} {...(styles[id] as unknown as LayerProps)} id={id} />
  ));
}

/** The id of the area under a tap, or null when the tap hit none of ours. */
function areaIdOf(event: NativeSyntheticEvent<PressEventWithFeatures>): string | null {
  const id: unknown = event.nativeEvent.features[0]?.properties?.id;
  return typeof id === 'string' ? id : null;
}

function requestLayersOf(source: string, styles: Record<RequestLayerId, RequestLayerStyle>) {
  return REQUEST_LAYER_IDS.filter((id) => REQUEST_SOURCE_OF[id] === source).map((id) => (
    <Layer key={id} {...(styles[id] as unknown as LayerProps)} id={id} />
  ));
}

function layersOf(source: string, styles: Record<RouteLayerId, RouteLayerStyle>) {
  return ROUTE_LAYER_IDS.filter((id) => SOURCE_OF[id] === source).map((id) => (
    // The style is plain data checked by route-layers.test.ts; MapLibre's types want its own expression tuples.
    <Layer key={id} {...(styles[id] as unknown as LayerProps)} id={id} />
  ));
}

export function RouteMap({
  route,
  routeParts,
  departure,
  stops = NO_STOPS,
  myStop,
  previewRoute,
  requestPin,
  requestAreas = NO_AREAS,
  onSelectArea,
  car,
  campus,
  padding,
  attributionBottom,
  urls,
  locationPorts,
  testID = 'route-map',
}: RouteMapProps) {
  const theme = useAppTheme();
  const styles = useMemo(
    () => routeLayerStyles(theme.map, theme.size.mapRoute),
    [theme.map, theme.size.mapRoute],
  );
  const requestStyles = useMemo(
    () => requestLayerStyles(theme.map, theme.size.mapRoute),
    [theme.map, theme.size.mapRoute],
  );
  const routeData = useMemo(
    () => (routeParts ? routePartsFeatures(routeParts) : routeFeatures(route)),
    [route, routeParts],
  );
  const previewData = useMemo(
    () => (previewRoute === undefined ? null : routeFeatures(previewRoute)),
    [previewRoute],
  );
  const pinData = useMemo(
    () => (requestPin === undefined ? null : requestPinFeatures(requestPin)),
    [requestPin],
  );
  const areaStyles = useMemo(() => areaLayerStyles(theme.map), [theme.map]);
  // Always mounted, empty when there is no area: MapLibre adds a layer that arrives later on top of the style, so
  // a disc added after the route would cover it (the same reason the route and marker sources never unmount).
  const areaData = useMemo(() => areaFeatures(requestAreas), [requestAreas]);
  const badgeData = useMemo(
    () => (requestAreas.length === 0 ? null : areaBadgeFeatures(requestAreas)),
    [requestAreas],
  );
  const carStyle = useMemo(() => carLayerStyle(theme.map), [theme.map]);
  const carData = useMemo(() => carFeatures(car), [car]);
  const onPressArea = (event: NativeSyntheticEvent<PressEventWithFeatures>) => {
    const id = areaIdOf(event);
    if (id !== null) onSelectArea?.(id);
  };
  const campusData = useMemo(() => campusFeatures(campus), [campus]);
  // The numbered stops are drawn on the phone (07 §6.4): a feature names its image once the file has arrived.
  const scale = useChipScale();
  const colours = useMemo<ChipColours>(
    () => ({
      label: theme.map.label,
      labelAlt: theme.map.labelAlt,
      mine: theme.map.pinMine,
      fill: theme.map.chip,
      shadow: theme.colors.onPrimaryContainer,
    }),
    [theme.map, theme.colors.onPrimaryContainer],
  );
  const stopRequests = useMemo(
    () => stops.map((s) => stopChipRequest(s.n, s.mine === true, scale, colours)),
    [stops, scale, colours],
  );
  const chipImages = useChipImages(stopRequests);
  const markerData = useMemo(() => {
    const data = markerFeatures({ departure, stops, myStop });
    const ids = new Map(
      stops.map((s, i) => [MARKER_IMAGE.stop(s.n, s.mine === true), stopRequests[i]?.id]),
    );
    return {
      ...data,
      features: data.features.map((feature) => {
        const id = ids.get(feature.properties.icon);
        return id !== undefined && id in chipImages
          ? { ...feature, properties: { ...feature.properties, icon: id } }
          : feature;
      }),
    };
  }, [departure, stops, myStop, stopRequests, chipImages]);
  const areasBox = useMemo(() => areaBounds(requestAreas), [requestAreas]);
  const bounds = routeBounds([
    ...(routeParts ? routeParts.flat() : (route ?? [])),
    departure,
    ...stops.map((s) => s.at),
    myStop,
    ...(previewRoute ?? []),
    requestPin,
    campus.at,
    // The corners of the disc's box, so the frame holds every disc whole.
    ...(areasBox
      ? [
          { lng: areasBox[0], lat: areasBox[1] },
          { lng: areasBox[2], lat: areasBox[3] },
        ]
      : []),
  ]);

  return (
    <CousjMap
      center={campus.at}
      bounds={bounds}
      padding={padding}
      urls={urls}
      attributionBottom={attributionBottom}
      {...(locationPorts ? { locationPorts } : {})}
      testID={testID}
    >
      <Images images={MARKER_IMAGES} />
      {Object.keys(chipImages).length === 0 ? null : <Images images={chipImages} />}
      <GeoJSONSource id="cousj-areas" data={areaData} onPress={onPressArea}>
        {areaLayersOf('cousj-areas', areaStyles)}
      </GeoJSONSource>
      <GeoJSONSource id="cousj-route" data={routeData}>
        {layersOf('cousj-route', styles)}
      </GeoJSONSource>
      {previewData === null ? null : (
        <GeoJSONSource id="cousj-preview" data={previewData}>
          {requestLayersOf('cousj-preview', requestStyles)}
        </GeoJSONSource>
      )}
      {pinData === null ? null : (
        <GeoJSONSource id="cousj-request-pin" data={pinData}>
          {requestLayersOf('cousj-request-pin', requestStyles)}
        </GeoJSONSource>
      )}
      <GeoJSONSource id="cousj-campus" data={campusData}>
        {layersOf('cousj-campus', styles)}
      </GeoJSONSource>
      <GeoJSONSource id="cousj-markers" data={markerData}>
        {layersOf('cousj-markers', styles)}
      </GeoJSONSource>
      {badgeData === null ? null : (
        <GeoJSONSource id="cousj-area-badges" data={badgeData} onPress={onPressArea}>
          {areaLayersOf('cousj-area-badges', areaStyles)}
        </GeoJSONSource>
      )}
      {car === undefined ? null : (
        <GeoJSONSource id="cousj-driver-live" data={carData}>
          <Layer {...(carStyle as unknown as LayerProps)} id={CAR_LAYER_ID} />
        </GeoJSONSource>
      )}
    </CousjMap>
  );
}
