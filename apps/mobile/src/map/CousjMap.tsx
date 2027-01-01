// CousjMap (05 §4.9, D9; B14b): the app's one MapLibre map, in map style D. The map itself is hidden from
// screen readers (05 RouteMap: a StopList or a label card beside it is the text twin); MapLibre's own logo and
// attribution button are off, since our AttributionControl draws the credit, always visible (07 §5.3, §6.1);
// the compass shows when the map is rotated, tinted `primary` (07's CousjMap row).
// Location (Q8b; 05 §10.1; 08 BR-07.1): only a map that needs the position (`askLocation`, the pin picker M17)
// asks, once, the first time it opens, after our explainer and Continue; Home and the trip day never ask. Refused,
// the map still works and a tap gives the point to place a pin by hand. A config URL that is not http(s) shows no
// map (fails closed). Without `urls`, the map takes them from the public config (B14b part C, map-config.ts):
// our own tiles, or OpenFreeMap when an admin chose that fallback; while they are read, and with no usable
// config, it shows no map, only the credit, and asks nothing.
// The pin picker (M17, B27) moves the camera through the map's handle (`ref`: centre on a point, step the zoom)
// and learns where the map came to rest (`onMoveEnd`): that is the point under its fixed centre pin. Its
// `locate` is "Use my location" (05 §10.1): one foreground read, then the camera moves there; only MapLibre's own in-memory last fix remains, never written or sent.
import {
  Camera,
  Map,
  UserLocation,
  type CameraRef,
  type PressEvent,
  type ViewPadding,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { type NativeSyntheticEvent, ScrollView, StyleSheet, View } from 'react-native';
import style from '../../assets/map/cousj-light.json';
import { useAppTheme } from '../theme/theme';
import { useTranslation } from 'react-i18next';
import { AppButton } from '../ui/AppButton';
import { AppText } from '../ui/AppText';
import { AttributionControl } from '../ui/AttributionControl';
import {
  locateMe,
  locationOnMapOpen,
  type LocateOutcome,
  type MapLocationAccess,
  type MapLocationPorts,
} from './map-location';
import { platformLocationPorts } from './map-location-ports';
import { useMapUrls } from './map-config';
import { type MapUrls, resolveMapStyle } from './map-style';
import type { GeoBounds } from './route-layers';

export type LatLng = { lat: number; lng: number };

/** What a screen may do with the camera (the pin picker, B27). */
export interface CousjMapHandle {
  /** Centres the camera on a point, keeping the zoom unless one is given. */
  easeTo: (center: LatLng, zoom?: number) => void;
  /** Steps the zoom from where the map rests (+1 in, -1 out), inside 5 to 20. */
  zoomBy: (delta: number) => void;
  /**
   * "Use my location" (05 §10.1): reads one position in the foreground, with our explainer first when the
   * permission is not there yet, and centres the camera on it. The position is handed to the camera and not kept by us.
   */
  locate: () => Promise<LocateOutcome>;
  /** Frames `bounds` again, inside the padding given (the sheet as it stands) or the map's own. */
  fitRoute: (padding?: ViewPadding) => void;
}

const MIN_ZOOM = 5;
const MAX_ZOOM = 20;
const CAMERA_MS = 300;

export interface CousjMapProps {
  center: LatLng;
  /** The tile, glyph and sprite URLs; left out, they come from the public config (`map.*`). */
  urls?: MapUrls;
  zoom?: number;
  /** A box to frame instead of the centre and zoom (the route map, B14b part D). */
  bounds?: GeoBounds | null;
  /** Where the screen's sheet and buttons cover the map, so the framed box stays in the part left free. */
  padding?: ViewPadding;
  /** Frames the box again when it or the padding changes, until the member moves the map (the route map). */
  refit?: boolean;
  /** A tap on the map: the point, for placing a pin by hand. */
  onPress?: (point: LatLng) => void;
  /** Where the map came to rest after a move (a pan, a zoom, or the camera's own move). */
  onMoveEnd?: (center: LatLng) => void;
  ref?: Ref<CousjMapHandle>;
  /** Draws the position dot without asking: the OS permission was given earlier (Home, 04 §4.5 rule 2). */
  showPosition?: boolean;
  /** The style loaded or failed to load, or its URLs are unusable: Home shows "Map unavailable" over a failure. */
  onLoadState?: (state: 'loaded' | 'failed') => void;
  /** Asks for the member's position on the first open (the pin picker only, 05 §10.1); off by default. */
  askLocation?: boolean;
  /** Use no position, whatever was granted (a withdrawn consent): no dot, no open explainer, no move to a fix. */
  hidePosition?: boolean;
  /** Called once when the OS location grant was just given (the pin picker records its consent then). */
  onLocationGranted?: () => void;
  /** The credit's distance from the bottom, so a screen keeps it 8 dp above its sheet (07 §5.3). */
  attributionBottom?: number;
  /** Where the compass sits (shown when the map is turned), for a screen with its own button at the top. */
  compassPosition?: { top: number; right: number };
  /** Where the location explainer starts, for a screen with its own button at the top (M17's Back). */
  explainerTop?: number;
  children?: ReactNode;
  /** Drawn over the map and under the location explainer (the pin picker's "Map unavailable"). */
  cover?: ReactNode;
  /** The platform's location ports; tests give fakes. */
  locationPorts?: MapLocationPorts;
  testID?: string;
}

function safeStyle(urls: MapUrls | null) {
  if (urls === null) return null;
  try {
    return resolveMapStyle(style, urls);
  } catch {
    return null;
  }
}

export function CousjMap({
  center,
  urls: given,
  zoom = 13,
  bounds,
  padding,
  refit = false,
  onPress,
  onMoveEnd,
  ref,
  askLocation = false,
  hidePosition = false,
  showPosition = false,
  onLoadState,
  onLocationGranted,
  attributionBottom,
  compassPosition,
  explainerTop,
  children,
  cover,
  locationPorts = platformLocationPorts,
  testID = 'cousj-map',
}: CousjMapProps) {
  const theme = useAppTheme();
  const loadStateRef = useRef(onLoadState);
  const configured = useMapUrls(given === undefined, () => loadStateRef.current?.('failed'));
  const urls = given ?? configured;
  const mapStyle = useMemo(
    () => safeStyle(urls),
    [urls?.tilesUrl, urls?.glyphsUrl, urls?.spriteUrl], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const { t } = useTranslation();
  const camera = useRef<CameraRef>(null);
  // Reduced motion: the camera jumps (07 §10; the theme's scale is 0 then).
  const cameraMs = theme.animation.scale === 0 ? 0 : CAMERA_MS;
  // The zoom the map rests at, for the zoom buttons
  const restingZoom = useRef(zoom);
  // The member has moved the map: it is theirs until they ask for the route again.
  const moved = useRef(false);
  const [access, setAccess] = useState<MapLocationAccess | null>(null);
  // The explainer's answer, while it is on screen
  const [explainer, setExplainer] = useState<((go: boolean) => void) | null>(null);
  const grantedRef = useRef(onLocationGranted);
  useEffect(() => {
    grantedRef.current = onLocationGranted;
    loadStateRef.current = onLoadState;
  });
  // URLs were read and cannot make a style: the same as a style that failed. While they are read there is no news.
  const unusable = urls !== null && mapStyle === null;
  useEffect(() => {
    if (unusable) loadStateRef.current?.('failed');
  }, [unusable]);

  // The one explainer card: every ask that needs it waits on the same answer (a second card would orphan the
  // first ask), and leaving the map answers it "Not now" so no ask waits for ever.
  const waiting = useRef<((go: boolean) => void)[]>([]);
  const answerExplainer = useCallback((go: boolean) => {
    const asks = waiting.current;
    waiting.current = [];
    setExplainer(null);
    for (const resolve of asks) resolve(go);
  }, []);
  const showExplainer = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        waiting.current.push(resolve);
        setExplainer(() => answerExplainer);
      }),
    [answerExplainer],
  );
  useEffect(() => () => answerExplainer(false), [answerExplainer]);
  // The position becoming hidden while an ask waits: the ask is answered no, and a fix already on its way is
  // dropped (the count moved while it was read).
  const hidings = useRef(0);
  useEffect(() => {
    if (hidePosition) return undefined;
    return () => {
      hidings.current += 1;
      answerExplainer(false);
    };
  }, [hidePosition, answerExplainer]);

  useImperativeHandle(
    ref,
    () => ({
      easeTo: ({ lat, lng }, zoom) => {
        if (zoom !== undefined) restingZoom.current = zoom;
        camera.current?.easeTo({
          center: [lng, lat],
          ...(zoom === undefined ? {} : { zoom }),
          duration: cameraMs,
        });
      },
      zoomBy: (delta) => {
        moved.current = true;
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, restingZoom.current + delta));
        restingZoom.current = next;
        camera.current?.zoomTo(next, { duration: cameraMs });
      },
      fitRoute: (around) => {
        if (!bounds) return;
        moved.current = false;
        camera.current?.fitBounds([...bounds], {
          padding: around ?? padding,
          duration: cameraMs,
        });
      },
      locate: async () => {
        const before = hidings.current;
        const outcome = await locateMe(locationPorts, showExplainer);
        if (hidings.current !== before) return { kind: 'declined' };
        if (outcome.kind === 'found') {
          setAccess('granted');
          camera.current?.easeTo({
            center: [outcome.point.lng, outcome.point.lat],
            duration: cameraMs,
          });
          if (outcome.fresh) grantedRef.current?.();
        }
        return outcome;
      },
    }),
    [locationPorts, showExplainer, cameraMs, bounds, padding],
  );

  // The camera takes `bounds` and `padding` once, as it mounts. A sheet measured after that, or a route that
  // changes, is framed here.
  const frame = JSON.stringify([bounds, padding]);
  const framed = useRef<string | null>(null);
  useEffect(() => {
    if (mapStyle === null || framed.current === frame) return;
    const first = framed.current === null;
    framed.current = frame;
    if (first || !refit || moved.current || !bounds) return;
    camera.current?.fitBounds([...bounds], { padding, duration: cameraMs });
  }, [frame, mapStyle, refit, bounds, padding, cameraMs]);

  useEffect(() => {
    if (mapStyle === null || !askLocation) return;
    let live = true;
    const explain = () => (live ? showExplainer() : Promise.resolve(false));
    void locationOnMapOpen(locationPorts, explain, () => grantedRef.current?.()).then((answer) => {
      if (live) setAccess(answer);
    });
    return () => {
      live = false;
      answerExplainer(false);
    };
  }, [mapStyle, askLocation, locationPorts, showExplainer, answerExplainer]);

  const edge = theme.space['2'];
  // At large text the explainer can be taller than what the screen leaves free, so it stops at whatever covers
  // the map. With room to spare its words scroll and its buttons stay; with less, all of it scrolls. With no room
  // for even one button (a full sheet) it is left as it is.
  const [height, setHeight] = useState(0);
  const room = height - (explainerTop ?? edge * 2) - (attributionBottom ?? edge);
  const capped = height > 0 && room >= theme.size.touchMin;
  // Both buttons on their own rows and two lines of words at font 2.0.
  const buttonsStay = !capped || room >= theme.size.touchMin * 5;
  const words = <AppText role="body">{t('pin.location_explainer')}</AppText>;
  const answers = explainer !== null && (
    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: edge }}>
      <AppButton label={t('common.continue')} onPress={() => explainer(true)} />
      <AppButton label={t('common.notNow')} variant="text" onPress={() => explainer(false)} />
    </View>
  );
  return (
    <View
      style={StyleSheet.absoluteFill}
      testID={testID}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    >
      {mapStyle !== null && (
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={mapStyle}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          attribution={false}
          logo={false}
          tintColor={theme.colors.primary}
          {...(compassPosition === undefined ? {} : { compassPosition })}
          onPress={(event: NativeSyntheticEvent<PressEvent>) => {
            const [lng, lat] = event.nativeEvent.lngLat;
            onPress?.({ lat, lng });
          }}
          onDidFinishLoadingMap={() => {
            // Android drops a camera move made before the map is ready.
            if (refit && bounds && !moved.current) {
              camera.current?.fitBounds([...bounds], { padding, duration: cameraMs });
            }
            onLoadState?.('loaded');
          }}
          onDidFailLoadingMap={() => onLoadState?.('failed')}
          onRegionDidChange={(event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
            const { center: rest, zoom: restZoom } = event.nativeEvent;
            restingZoom.current = restZoom;
            if (event.nativeEvent.userInteraction) moved.current = true;
            onMoveEnd?.({ lat: rest[1], lng: rest[0] });
          }}
          testID="maplibre-map"
        >
          <Camera
            ref={camera}
            initialViewState={
              bounds
                ? { bounds: [...bounds], padding }
                : { center: [center.lng, center.lat], zoom, ...(padding ? { padding } : {}) }
            }
          />
          {!hidePosition && (showPosition || access === 'granted') && <UserLocation />}
          {children}
        </Map>
      )}
      {cover}
      {/* Held off both edges, so a credit long enough to wrap never runs into a rounded corner (M20). */}
      <View
        testID="map-attribution-row"
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          start: edge,
          end: edge,
          bottom: attributionBottom ?? edge,
          flexDirection: 'row',
          justifyContent: 'flex-end',
        }}
      >
        <View style={{ flexShrink: 1 }}>
          <AttributionControl />
        </View>
      </View>
      {explainer !== null && (
        <View
          testID="map-location-explainer"
          style={{
            position: 'absolute',
            start: edge * 2,
            end: edge * 2,
            top: explainerTop ?? edge * 2,
            ...(capped ? { maxHeight: room } : {}),
            // Tight, with the buttons side by side, so that the card ends above a half-open sheet.
            padding: edge,
            gap: edge,
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.surface,
          }}
        >
          {buttonsStay ? (
            <>
              <ScrollView
                testID="map-location-explainer-scroll"
                persistentScrollbar
                style={{ flexGrow: 0, flexShrink: 1 }}
              >
                {words}
              </ScrollView>
              {answers}
            </>
          ) : (
            <ScrollView
              testID="map-location-explainer-scroll"
              persistentScrollbar
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ gap: edge }}
            >
              {words}
              {answers}
            </ScrollView>
          )}
        </View>
      )}
    </View>
  );
}
