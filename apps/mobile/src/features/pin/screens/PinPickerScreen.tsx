// M17 Pin picker (05 M17, §4.9, §10.1; 07 PinPlacer, DepartureMarker; S0-92, S0-93, S0-100; B27): one point in
// the member's area for one campus. The map moves under a fixed centre pin (the driver's navy car circle, or the
// passenger's teal teardrop with its tip on the point); a tap on the map recentres it there, so no drag is ever
// needed (WCAG 2.5.7), and + and − zoom it. The sheet (AppBottomSheet) shows at peek the place and the drive
// time, read as one sentence ("Selected point: near Kaslik, 22 minutes to CST"), under the privacy tip the first
// 3 times (with Got it; the route counts them; among the tools on a small screen or with large text), which is
// then an "About this point" row in the tools; a refused
// point at the top; "Use my location", first of the tools. "Confirm this point" is the bar's. The map is hidden
// from screen readers, whose path is Use my location, the place, then Confirm. No coordinate is ever shown. The
// route (B27 part 2) owns
// the point check, the location flow and the hand-back; this screen only draws what it is given.
// Pin centre: the pin sits at the map's own centre, so the point under it is the camera's centre with no
// padding to reconcile. While the tip is in the peek the map ends at the peek's top (under its rounded corners),
// so the pin stays in view above it.
import { tokens } from '@cousj/design-tokens';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tk } from '@cousj/i18n';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Keyboard, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import pickupMarker from '../../../../assets/map/markers/mk-pickup.png';
import type { PinPurpose } from '../../../lib/pin-result';
import {
  CousjMap,
  type CousjMapHandle,
  type LatLng,
  type LocateOutcome,
  type MapUrls,
} from '../../../map';
import { PIN_TIP_OFFSET } from '../../../map/route-layers';
import { useAppTheme } from '../../../theme/theme';
import { ActionBar } from '../../../ui/ActionBar';
import { AppBottomSheet, type SheetIndex } from '../../../ui/AppBottomSheet';
import { AppButton } from '../../../ui/AppButton';
import { AppIcon } from '../../../ui/AppIcon';
import { AppIconButton } from '../../../ui/AppIconButton';
import { AppText } from '../../../ui/AppText';
import { PlaceSearch, type PlaceSearcher } from './PlaceSearch';
import { ListRow } from '../../../ui/ListRow';
import { MapControls } from '../../../ui/MapControls';
import { PermissionState } from '../../../ui/PermissionState';
import { useScreenReader } from '../../../lib/useScreenReader';
import { useAnnounce } from '../../../ui/useAnnounce';
import { MapUnavailable } from '../../../ui/MapUnavailable';
import { StatusStrip } from '../../../ui/StatusStrip';

/** mk-pickup's size in dp: the 30 × 40 teardrop and its shadow margin (tools/markers). */
const PICKUP_WIDTH = 42;
const PICKUP_HEIGHT = 52;
/** The driver's point marker (S0-100): a 28 dp navy circle with a 16 dp car. */
const DEPARTURE_SIZE = 28;
/** Past this, the peek says the point moves to the nearest road (05 M17 States). */
const SNAP_NOTICE_M = 50;
/** The attribution sits 8 dp above the sheet (07 §5.3); the map buttons 8 dp above its 24 dp row. */
const ABOVE_SHEET = tokens.space['2'];
const ABOVE_ATTRIBUTION = tokens.space['2'] + tokens.space['6'] + tokens.space['2'];
/** The room the back button takes beside the search bar (B94). */
const BACK_ROOM = tokens.space['9'] + tokens.space['2'];
/** Before the sheet reports its height: the 104 dp bar and a one-line peek under the handle row. */
const FIRST_SHEET = 208;
/**
 * Where the open tip fits in the peek: a screen this tall, with text no larger than this. Below it the sheet would
 * cover the Back button, the map and the location explainer, so the tip stays among the tools.
 */
const TIP_PEEK_SCREEN = 740;
const TIP_PEEK_FONT = 1;

/** The check of the point under the pin (trip-quote's `pin` mode), as the route holds it. */
export type PinCheck =
  | { status: 'idle' }
  | { status: 'checking' }
  | {
      status: 'ready';
      /** The nearest curated place, or the locality. */
      label: string;
      /** The drive to (or from) the campus, when the check gave it. */
      driveS: number | null;
      /** How far the point moved to the nearest road. */
      snapM: number;
    }
  /** A refused point (pin_off_road, pin_out_of_area) or a failed check, already in words. */
  | {
      status: 'error';
      message: string;
      /** A failure worth asking again: the strip offers Try again. */ retryable?: boolean;
    };

/** One row of Common spots or Recent: the name or label, and the point it centres the map on (never shown). */
export interface PinSpot {
  key: string;
  title: string;
  point: LatLng;
}

/** What the location flow has to say (05 §10.1). */
export type LocationNotice = 'approximate' | 'off' | 'servicesOff';

export interface PinPickerScreenProps {
  purpose: PinPurpose;
  direction: 'to_campus' | 'from_campus';
  /** The chosen campus's short name ("CST"). */
  campusName: string;
  /** Where the map opens. */
  center: LatLng;
  /** The map's URLs; left out, the public config gives them. */
  mapUrls?: MapUrls;
  check: PinCheck;
  /** The privacy tip, open in full (the first 3 opens) or as the "About this point" row. */
  tip: 'open' | 'row';
  onDismissTip: () => void;
  onOpenTip: () => void;
  /** The campus's Common spots and the member's Recent points (05 M17; none: no section). */
  commonSpots?: readonly PinSpot[];
  recent?: readonly PinSpot[];
  /** The place-name search (B94; features.place_search): left out, there is no search bar. */
  search?: PlaceSearcher;
  /** A row was pressed: the route centres the map there, and the check runs as for a tap. */
  onPickSpot?: (point: LatLng) => void;
  /** A point to centre on (Use my location, a list row); a new `seq` centres again. */
  focus?: LatLng & { seq: number };
  /** The map asks for the position when it opens (CousjMap's explainer, Q8b). */
  askLocation?: boolean;
  /** Draw no position dot, whatever was granted earlier (a withdrawn consent). */
  hidePosition?: boolean;
  /** The OS grant was just given (once): the route records the consent. */
  onLocationGranted?: () => void;
  locating?: boolean;
  locationNotice?: LocationNotice | null;
  /**
   * The button was pressed; the map then reads the position and centres on it (CousjMap's `locate`). An answer
   * of false, given at once or later, means the position must not be read (the consent was withdrawn).
   */
  onUseMyLocation: () => void | boolean | Promise<boolean>;
  /** What the read came to, for the notice (the point itself stays with the map). */
  onLocated?: (outcome: LocateOutcome) => void;
  /** Asks the check again (the strip's Try again). */
  onRetry?: () => void;
  onOpenSettings?: () => void;
  onCloseNotice?: () => void;
  onCenterChange: (center: LatLng) => void;
  confirming?: boolean;
  onConfirm: () => void;
  onBack: () => void;
  /** The sheet's first height: full with a screen reader on, or when the map cannot load (05 §4.9, M17). */
  sheetOpensAt?: SheetIndex;
}

const isDriverPoint = (purpose: PinPurpose) => purpose === 'departure' || purpose === 'destination';

/** One step of a move action, in metres: about one building, so a corner can be reached (05 §14 2.1.1). */
const MOVE_M = 25;
const METRES_PER_DEGREE = 111_320;
const MOVES = [
  { name: 'north', label: tk('pin.move.north'), north: 1, east: 0 },
  { name: 'south', label: tk('pin.move.south'), north: -1, east: 0 },
  { name: 'east', label: tk('pin.move.east'), north: 0, east: 1 },
  { name: 'west', label: tk('pin.move.west'), north: 0, east: -1 },
] as const;

/** The pin over the map's centre: one focus stop, moved by its four actions as well as by dragging the map. */
function PinPlacer({
  driver,
  label,
  onMove,
}: {
  driver: boolean;
  label: string;
  onMove: (north: number, east: number) => void;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
    >
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={MOVES.map((move) => ({ name: move.name, label: t(move.label) }))}
        onAccessibilityAction={(event) => {
          const move = MOVES.find((one) => one.name === event.nativeEvent.actionName);
          if (move !== undefined) onMove(move.north, move.east);
        }}
      >
        {driver ? (
          <View
            testID="pin-placer-driver"
            style={{
              width: DEPARTURE_SIZE,
              height: DEPARTURE_SIZE,
              borderRadius: theme.radius.full,
              backgroundColor: theme.colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppIcon name="pin.driver" size="strip" color="onPrimary" />
          </View>
        ) : (
          // The map's own "my pickup" marker at its size in dp, lifted so that its tip is on the point.
          <Image
            testID="pin-placer-mine"
            source={pickupMarker}
            style={{
              width: PICKUP_WIDTH,
              height: PICKUP_HEIGHT,
              transform: [{ translateY: -(PICKUP_HEIGHT / 2 - PIN_TIP_OFFSET) }],
            }}
          />
        )}
      </View>
    </View>
  );
}

/** The 36 dp disc before a tool's row (M17). */
function Disc({ icon, tone }: { icon: AppIconName; tone?: 'tonal' }) {
  const theme = useAppTheme();
  const size = theme.space['7'] + theme.space['1']; // 36 dp
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: theme.radius.full,
        backgroundColor:
          tone === 'tonal' ? theme.colors.secondaryContainer : theme.colors.chatBubbleTheirs,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppIcon
        name={icon}
        size="sm"
        color={tone === 'tonal' ? 'onSecondaryContainer' : 'onSurfaceVariant'}
      />
    </View>
  );
}

/** One list of the sheet's tools (Common spots, Recent): a section title over rows that centre the map. */
function SpotList({
  title,
  spots,
  onPick,
  testID,
  icon,
}: {
  icon: AppIconName;
  title: string;
  spots: readonly PinSpot[];
  onPick?: (point: LatLng) => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  if (spots.length === 0) return null;
  return (
    <View>
      <AppText role="sectionTitle" style={{ color: theme.colors.onSurfaceVariant }}>
        {title}
      </AppText>
      <View style={{ marginHorizontal: -tokens.layout.gutter }}>
        {spots.map((spot) => (
          <ListRow
            key={spot.key}
            title={spot.title}
            chevron={false}
            divider
            leading={<Disc icon={icon} />}
            accessibilityHint={t('pin.spot.hint')}
            onPress={() => onPick?.(spot.point)}
            testID={`${testID}-${spot.key}`}
          />
        ))}
      </View>
    </View>
  );
}

export function PinPickerScreen({
  purpose,
  direction,
  campusName,
  center,
  mapUrls,
  check,
  tip,
  onDismissTip,
  onOpenTip,
  commonSpots = [],
  recent = [],
  search,
  onPickSpot,
  focus,
  askLocation = false,
  hidePosition,
  onLocationGranted,
  locating = false,
  locationNotice = null,
  onUseMyLocation,
  onLocated,
  onRetry,
  onOpenSettings,
  onCloseNotice,
  onCenterChange,
  confirming = false,
  onConfirm,
  onBack,
  sheetOpensAt: asked = 0,
}: PinPickerScreenProps) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const map = useRef<CousjMapHandle>(null);
  // 05 M17: at full with a screen reader on, and when the map cannot load ("Map unavailable", the lists still usable).
  const screenReader = useScreenReader();
  const [mapFailed, setMapFailed] = useState(false);
  const sheetOpensAt: SheetIndex = screenReader || mapFailed ? 2 : asked;
  const [sheetIndex, setSheetIndex] = useState<SheetIndex>(sheetOpensAt);
  const [openedAt, setOpenedAt] = useState(sheetOpensAt);
  if (openedAt !== sheetOpensAt) {
    setOpenedAt(sheetOpensAt);
    setSheetIndex(sheetOpensAt);
  }
  const [sheetHeight, setSheetHeight] = useState(FIRST_SHEET);
  // The sheet's height at peek: what the map ends above while the tip is there.
  const [peekSheet, setPeekSheet] = useState(FIRST_SHEET);
  const { height: screenHeight, fontScale } = useWindowDimensions();
  const tipInPeek = tip === 'open' && screenHeight >= TIP_PEEK_SCREEN && fontScale <= TIP_PEEK_FONT;
  const [searching, setSearching] = useState(false);
  // The full sheet hides the search bar, except where the sheet opens at full: a screen reader on, or no map, and
  // the search is then a way to choose without it. Hidden, it keeps what was typed.
  const searchShown = search !== undefined && (sheetIndex !== 2 || screenReader || mapFailed);
  // A hidden field must not keep the keyboard up.
  useEffect(() => {
    if (!searchShown && searching) Keyboard.dismiss();
  }, [searchShown, searching]);
  const driver = isDriverPoint(purpose);
  // Where the pin is now: the move actions step from here, and repeat before the camera has come to rest.
  const at = useRef(center);
  const goTo = (point: LatLng) => {
    at.current = point;
    map.current?.easeTo(point);
  };
  const move = (north: number, east: number) => {
    const { lat, lng } = at.current;
    const step = MOVE_M / METRES_PER_DEGREE;
    goTo({
      lat: lat + north * step,
      lng: lng + (east * step) / Math.cos((lat * Math.PI) / 180),
    });
  };

  // Use my location: centre on the point the route found, each time it gives a new one. With no map no camera moves
  // and nothing comes to rest, so the point is set directly; a map already moved away from it keeps its own place.
  const focusSeq = focus?.seq;
  const restedSince = useRef(false);
  useEffect(() => {
    restedSince.current = false;
    if (focus !== undefined) goTo({ lat: focus.lat, lng: focus.lng });
  }, [focusSeq]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (mapFailed && focus !== undefined && !restedSince.current) {
      onCenterChange?.({ lat: focus.lat, lng: focus.lng });
    }
  }, [focusSeq, mapFailed]); // eslint-disable-line react-hooks/exhaustive-deps

  const hint =
    purpose === 'home'
      ? tk('pin.home_hint')
      : driver
        ? tk('pin.departure_hint')
        : tk('pin.search_pickup_hint');
  const minutes =
    check.status === 'ready' && check.driveS !== null
      ? Math.max(1, Math.round(check.driveS / 60))
      : null;
  const towards = direction === 'to_campus' ? 'to' : 'from';
  const place = check.status === 'ready' ? t('pin.peek.place', { place: check.label }) : null;
  const drive =
    minutes === null ? null : t(`pin.peek.driveTime.${towards}`, { minutes, campus: campusName });
  const selected =
    check.status !== 'ready'
      ? undefined
      : minutes === null
        ? t('pin.selected.a11y', { place: check.label })
        : t(`pin.selected.drive.${towards}.a11y`, {
            place: check.label,
            count: minutes,
            campus: campusName,
          });

  useAnnounce(selected ?? null);
  useAnnounce(mapFailed ? t('map.unavailable') : null);
  const pinName = t(`pin.point.${purpose}.a11y`);
  const pinLabel =
    check.status === 'ready'
      ? t('pin.point.near.a11y', { point: pinName, place: check.label })
      : pinName;

  const edge = theme.space['4'];
  const mapBottom = tipInPeek ? Math.max(0, peekSheet - theme.radius.xl) : 0;
  // The two map buttons stand above the credit; with no room under the back button they would lie on it.
  const controlsBottom = sheetHeight + ABOVE_SHEET + ABOVE_ATTRIBUTION;
  const controlsRoom =
    screenHeight - controlsBottom - (insets.top + theme.space['2'] * 2 + theme.size.touchMin);
  const noRoomForControls = controlsRoom < theme.size.touchMin * 2 + theme.space['2'];
  const tipCard = (
    <View
      style={{
        gap: theme.space['2'],
        padding: theme.space['3'],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surfaceVariant,
      }}
    >
      <View style={{ flexDirection: 'row', gap: theme.space['2'], alignItems: 'center' }}>
        <AppIcon name="pin.privacy" size="sm" color="primary" />
        <AppText role="sectionTitle">{t('pin.about.title')}</AppText>
      </View>
      <AppText role="body">{t(hint)}</AppText>
      <View style={{ alignSelf: 'flex-end' }}>
        <AppButton label={t('common.gotIt')} variant="text" onPress={onDismissTip} />
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View testID="pin-map" style={[StyleSheet.absoluteFill, { bottom: mapBottom }]}>
        <CousjMap
          ref={map}
          center={center}
          zoom={15}
          urls={mapUrls}
          askLocation={askLocation}
          // Under the Back button: 8 dp, its 48 dp, then 8 dp.
          explainerTop={insets.top + theme.space['2'] * 2 + theme.size.touchMin}
          hidePosition={hidePosition}
          onLocationGranted={onLocationGranted}
          attributionBottom={Math.max(0, sheetHeight + ABOVE_SHEET - mapBottom)}
          onPress={goTo}
          onMoveEnd={(point) => {
            restedSince.current = true;
            at.current = point;
            onCenterChange?.(point);
          }}
          onLoadState={(state) => setMapFailed(state === 'failed')}
          cover={
            mapFailed ? <MapUnavailable bottomInset={Math.max(0, sheetHeight - mapBottom)} /> : null
          }
        />
        {mapFailed ? null : <PinPlacer driver={driver} label={pinLabel} onMove={move} />}
      </View>
      {/* While the search field is in use it takes the whole top row (the M17 search board). */}
      {searchShown && searching ? null : (
        <View
          style={{
            position: 'absolute',
            top: insets.top + theme.space['2'],
            start: edge,
            borderRadius: theme.radius.full,
            backgroundColor: theme.colors.surface,
          }}
        >
          <AppIconButton
            icon="back"
            accessibilityLabel={t('common.back.a11y')}
            onPress={onBack}
            floating
          />
        </View>
      )}
      <View
        style={{
          position: 'absolute',
          end: edge,
          bottom: controlsBottom,
        }}
        pointerEvents="box-none"
      >
        <MapControls
          hidden={mapFailed || sheetIndex === 2 || noRoomForControls}
          onZoomIn={() => map.current?.zoomBy(1)}
          onZoomOut={() => map.current?.zoomBy(-1)}
        />
      </View>
      <AppBottomSheet
        key={sheetOpensAt}
        name={t('sheet.name.point.a11y')}
        initialIndex={sheetOpensAt}
        onIndexChange={(index, height) => {
          setSheetIndex(index);
          setSheetHeight(height);
          if (index === 0) setPeekSheet(height);
        }}
        peek={
          <View
            style={{
              paddingHorizontal: edge,
              paddingBottom: theme.space['3'],
              gap: theme.space['2'],
            }}
          >
            {check.status === 'error' &&
              (check.retryable === true && onRetry ? (
                <StatusStrip kind="error" text={check.message} onPress={onRetry} action="retry" />
              ) : (
                <StatusStrip kind="error" text={check.message} />
              ))}
            {tipInPeek ? tipCard : null}
            <View
              accessible={selected !== undefined}
              accessibilityLabel={selected}
              accessibilityLiveRegion="polite"
              testID="pin-peek"
            >
              {/* While the first check runs, an empty line keeps the peek's height. */}
              <AppText role="cardTitle">{place ?? ' '}</AppText>
              {/* Under the tip the map ends at the peek, so a check keeps this line too. */}
              {(drive !== null || (tipInPeek && check.status === 'checking')) && (
                <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                  {drive ?? ' '}
                </AppText>
              )}
            </View>
            {check.status === 'ready' && check.snapM > SNAP_NOTICE_M && (
              <AppText role="secondary">
                {t('pin.snapped', { metres: Math.round(check.snapM) })}
              </AppText>
            )}
          </View>
        }
        bar={
          <ActionBar
            testID="pin.action"
            primary={{
              label: t('pin.confirm'),
              icon: 'action.confirmPoint',
              onPress: onConfirm,
              disabled: check.status === 'error',
              loading: confirming || check.status === 'checking',
            }}
          />
        }
      >
        {/* Set off from the peek, so nothing of it shows above the bar at the small height (publish-pin-10). */}
        <View
          testID="pin-tools"
          style={{ paddingHorizontal: edge, paddingTop: theme.space['2'], gap: theme.space['3'] }}
        >
          {locationNotice === 'off' && onOpenSettings && onCloseNotice ? (
            <PermissionState
              kind="location"
              onOpenSettings={onOpenSettings}
              onClose={onCloseNotice}
            />
          ) : locationNotice === 'approximate' ? (
            <StatusStrip kind="info" text={t('pin.location.approximate')} />
          ) : locationNotice === 'servicesOff' ? (
            <>
              <StatusStrip kind="warning" text={t('pin.location.servicesOff')} />
              {Platform.OS === 'ios' && onOpenSettings ? (
                <AppButton
                  label={t('common.openSettings')}
                  variant="text"
                  onPress={onOpenSettings}
                />
              ) : null}
            </>
          ) : null}
          {/* First of the tools (05 M17), so the lists never push it off screen. */}
          <View style={{ marginHorizontal: -edge }}>
            <ListRow
              title={t('pin.useMyLocation')}
              tint="primary"
              chevron={false}
              divider
              leading={<Disc icon="locate" tone="tonal" />}
              onPress={() => {
                const locate = () =>
                  void map.current?.locate().then((outcome) => {
                    // With no map no camera moves to the position: the point is set directly, as for a row.
                    if (mapFailed && outcome.kind === 'found') onCenterChange?.(outcome.point);
                    onLocated?.(outcome);
                  });
                const allowed = onUseMyLocation();
                if (allowed instanceof Promise) void allowed.then((yes) => yes && locate());
                else if (allowed !== false) locate();
              }}
              disabled={locating}
              testID="pin-use-my-location"
            />
          </View>
          {tip === 'row' ? (
            <View style={{ marginHorizontal: -edge }}>
              <ListRow title={t('pin.about.title')} onPress={onOpenTip} testID="pin-about" />
            </View>
          ) : tipInPeek ? null : (
            tipCard
          )}
          <SpotList
            title={t('pin.commonSpots')}
            spots={commonSpots}
            onPick={onPickSpot}
            testID="pin-place"
            icon="spot"
          />
          <SpotList
            title={t('pin.recent')}
            spots={recent}
            onPick={onPickSpot}
            testID="pin-recent"
            icon="recentPoint"
          />
        </View>
      </AppBottomSheet>
      {/* Drawn after the sheet, so that the results card lies over it. */}
      {search === undefined ? null : (
        <View
          testID="pin-search"
          pointerEvents="box-none"
          style={{
            display: searchShown ? 'flex' : 'none',
            position: 'absolute',
            top: insets.top + theme.space['2'],
            start: searching ? edge : edge + BACK_ROOM,
            end: edge,
          }}
        >
          <PlaceSearch
            search={search}
            onPick={(point) => onPickSpot?.(point)}
            onActiveChange={setSearching}
          />
        </View>
      )}
    </View>
  );
}
