// CampusesMap (05 M11, §4.9; 07 §6.4; B14b): Home's map, every active campus as a navy pin with its short-name block
// (the campus layers of route-layers.ts), framed to show them all, or centred on a lone one. A tap on a pin gives
// that campus's id, and M22 opens with it chosen. It draws no other member's point, route or position (05 M11 P1,
// P5) and never asks for the position (the dot shows only where the permission was given earlier, `showPosition`);
// like every map it is hidden from screen readers, since M22's list reaches every campus (05 M11 A11y). Home leaves
// it out while the points are not read, and when they cannot be. Its first frame is the member's area with the campus
// beside it when Home has them (`focus`, 04 §4.5 rules 1 and 2), else every campus (rule 3).
import {
  GeoJSONSource,
  type GeoJSONSourceRef,
  Images,
  Layer,
  type LayerProps,
  type PressEventWithFeatures,
  type ViewPadding,
} from '@maplibre/maplibre-react-native';
import type { CampusPoint } from '@cousj/api-client';
import { useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, type NativeSyntheticEvent } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { useTopOffset } from '../ui/RibbonFrame';
import { CAMPUS_LABEL_LAYER_ID, campusChipLayer } from './chip-layers';
import {
  CLUSTER_LAYER_IDS,
  CLUSTER_SOURCE_OPTIONS,
  clusterLayers,
  type ClusterWords,
} from './cluster-layers';
import { CousjMap, type CousjMapHandle } from './CousjMap';
import { fitFrame, type HomeFocus } from './home-frame';
import { MARKER_IMAGES } from './marker-images';
import type { MapLocationPorts } from './map-location';
import type { MapUrls } from './map-style';
import { ROUTE_LAYER_IDS, routeBounds, routeLayerStyles } from './route-layers';

const CAMPUS_LAYERS = ROUTE_LAYER_IDS.filter((id) => id.startsWith('cousj-campus-'));

/** The campus block draws over every pin, a cluster's included (07 §6.4). */
const BLOCK_LAYER = 'cousj-campus-block';
const ALONE = ['!', ['has', 'point_count']] as const;

export interface CampusesMapProps {
  campuses: readonly CampusPoint[];
  /** A tap on a campus pin: the campus's id. */
  onSelect: (campusId: string) => void;
  /** Where the card covers the map, so the framed box stays in the part left free. */
  padding?: ViewPadding;
  attributionBottom?: number;
  compassPosition?: { top: number; right: number };
  /** Home's default camera (04 §4.5 rules 1 and 2); left out, the camera frames every campus (rule 3). */
  focus?: HomeFocus | null;
  /** Draws the position dot: the OS permission was given earlier. The map never asks for it. */
  showPosition?: boolean;
  /** The map's style loaded or failed: a failure is Home's "Map unavailable". */
  onLoadState?: (state: 'loaded' | 'failed') => void;
  /** The camera's handle, for the zoom buttons. */
  ref?: Ref<CousjMapHandle>;
  urls?: MapUrls;
  locationPorts?: MapLocationPorts;
  testID?: string;
}

export function CampusesMap({
  campuses,
  onSelect,
  padding,
  attributionBottom,
  compassPosition,
  focus = null,
  showPosition = false,
  onLoadState,
  ref,
  urls,
  locationPorts,
  testID = 'campuses-map',
}: CampusesMapProps) {
  const theme = useAppTheme();
  const styles = useMemo(
    () => routeLayerStyles(theme.map, theme.size.mapRoute),
    [theme.map, theme.size.mapRoute],
  );
  const data = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: campuses.map((c, i) => ({
        type: 'Feature' as const,
        properties: { id: c.id, code: c.code, name: c.shortName, bit: 2 ** i },
        geometry: { type: 'Point' as const, coordinates: [c.at.lng, c.at.lat] },
      })),
    }),
    [campuses],
  );
  const { width, height: windowHeight, fontScale } = useWindowDimensions();
  const labelStyle = useMemo(() => campusChipLayer(theme.map, fontScale), [theme.map, fontScale]);
  const { t } = useTranslation();
  const clusters = useMemo(() => {
    const words: ClusterWords = (count, codes) =>
      codes === null
        ? t('map.chip.clusterMany', { count })
        : t('map.chip.cluster', { count, codes });
    return clusterLayers(
      theme.map,
      campuses.map((c) => c.code),
      words,
      fontScale,
    );
  }, [campuses, theme.map, fontScale, t]);
  const camera = useRef<CousjMapHandle>(null);
  const source = useRef<GeoJSONSourceRef>(null);
  useImperativeHandle(
    ref,
    () => ({
      easeTo: (center, zoom) => camera.current?.easeTo(center, zoom),
      zoomBy: (delta) => camera.current?.zoomBy(delta),
      fitRoute: (around) => camera.current?.fitRoute(around),
      locate: () => camera.current?.locate() ?? Promise.resolve({ kind: 'declined' } as const),
    }),
    [],
  );
  // One campus is a box with no size: the map centres on it at its default zoom instead.
  const height = windowHeight - useTopOffset(); // the ribbon's head is above the map's page
  // A focus frames the member's rounded area with its campus, zoom 9 to 13; none frames every campus.
  const frame = focus
    ? fitFrame(
        [focus.area, focus.campus],
        { width, height },
        // ViewPadding is physical (the camera's, not a style): equal on both sides, so no right-to-left flip is lost.
        // eslint-disable-next-line no-restricted-syntax
        { top: 0, bottom: 0, left: 0, right: 0, ...padding },
      )
    : null;
  const bounds =
    frame === null && campuses.length > 1 ? routeBounds(campuses.map((c) => c.at)) : null;
  const first = frame?.center ?? campuses[0]?.at ?? { lat: 33.89, lng: 35.5 };
  return (
    <CousjMap
      ref={camera}
      center={first}
      {...(frame ? { zoom: frame.zoom } : {})}
      bounds={bounds}
      showPosition={showPosition}
      onLoadState={onLoadState}
      padding={padding}
      urls={urls}
      attributionBottom={attributionBottom}
      {...(compassPosition === undefined ? {} : { compassPosition })}
      {...(locationPorts ? { locationPorts } : {})}
      testID={testID}
    >
      <Images images={MARKER_IMAGES} />
      <GeoJSONSource
        ref={source}
        id="cousj-campus"
        data={data}
        // The source's types want their own expression tuples; cluster-layers.test.ts checks the words.
        {...(CLUSTER_SOURCE_OPTIONS as unknown as object)}
        onPress={(event: NativeSyntheticEvent<PressEventWithFeatures>) => {
          const feature = event.nativeEvent.features[0];
          const id: unknown = feature?.properties?.id;
          if (typeof id === 'string') onSelect(id);
          else if (feature?.properties?.point_count && feature.geometry.type === 'Point') {
            const [lng, lat] = feature.geometry.coordinates as [number, number];
            source.current
              ?.getClusterExpansionZoom(feature.properties.cluster_id as number)
              .then((zoom) => camera.current?.easeTo({ lat, lng }, zoom))
              // The cluster changed under the tap: the camera stays, and the next tap asks again.
              .catch(() => undefined);
          }
        }}
      >
        <Layer
          {...({ ...labelStyle, filter: ALONE } as unknown as LayerProps)}
          id={CAMPUS_LABEL_LAYER_ID}
        />
        <Layer {...(clusters.chip as unknown as LayerProps)} id={CLUSTER_LAYER_IDS.chip} />
        {CAMPUS_LAYERS.filter((id) => id !== BLOCK_LAYER).map((id) => (
          // The style is plain data checked by route-layers.test.ts; MapLibre's types want its own expression tuples.
          <Layer
            key={id}
            {...({ ...styles[id], filter: ALONE } as unknown as LayerProps)}
            id={id}
          />
        ))}
        <Layer {...(clusters.pin as unknown as LayerProps)} id={CLUSTER_LAYER_IDS.pin} />
        <Layer
          {...({ ...styles[BLOCK_LAYER], filter: ALONE } as unknown as LayerProps)}
          id={BLOCK_LAYER}
        />
      </GeoJSONSource>
    </CousjMap>
  );
}
