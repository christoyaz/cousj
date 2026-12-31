// StopList (07 §5.4; the a11y annotation P11; 05 P3; S0-34, S0-58, S0-95): the route as a vertical
// timeline, the map's text twin on every map screen. A row is its 24 dp node, the time (tabular, a plain
// time, never "≈"), the label and a secondary line, and a trailing chip; a 2 dp navy connector joins the
// nodes. Nodes: the departure a navy circle with the car glyph; a rider's stop a white circle with a navy
// ring and its number; the viewer's own stop a white circle with a teal ring and a teal number, and a "You"
// chip; the campus a navy circle with the school glyph. Before acceptance another rider's stop is an area
// with no name ("Near Dekwaneh (approximate)", S0-95); after it the short name ("Maya K.", S0-34), never
// "Verified" (05 Q14). On trip day a rider's status (Waiting, Picked up, Absent, Dropped). Last, to a
// campus, the driver's promise ("Promise: at CST Mar Roukoz by 07:55"). Each row is one element read as one
// whole sentence in its visual order (P11): "Stop 2, Maya K., pickup, Jdeideh bridge, about 07:44, waiting";
// the container is a list. Colours are the theme's (teal `success` is `map.pinMine`'s value), so no map
// token is read here. The live part of the connector (grey behind the car) comes with the trip day (B38).
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tk } from '@cousj/i18n';
import { useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatTime } from '../lib/time';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { StatusChip, type StatusInk } from './StatusChip';

/** A rider's state on trip day (07 §5.4). */
export type StopStatus = 'waiting' | 'boarded' | 'no_show' | 'dropped';

/** Who stops there, as the viewer may see it (05 P3, S0-34, S0-95). */
type SeatedStop =
  /** Another rider after acceptance: the short name and the place. */
  | { who: 'rider'; name: string; place: string; status?: StopStatus }
  /** The viewer's own stop. */
  | { who: 'you'; place: string };

type Placed = { kind: 'pickup' | 'dropoff'; index: number };

export type StopEntry =
  | {
      kind: 'origin';
      at: Date;
      place: string;
      /** The driver's short name, after acceptance. */ name?: string;
    }
  | (Placed & { at: Date } & SeatedStop)
  /** Another rider before acceptance: an approximate area, no name, and no time (the server gives none). */
  | (Placed & { who: 'prospect'; area: string; at?: Date })
  /** `campuses.short_name`; no time before acceptance (the promise line says when). */
  | { kind: 'campus'; at?: Date; campus: string };

export interface StopListProps {
  /** In route order. */
  stops: readonly StopEntry[];
  /** To a campus: the driver's fixed promise (`latest_arrival_at`), shown last. */
  promise?: { campus: string; at: Date };
  testID?: string;
}

const STATUS: Record<StopStatus, { ink: StatusInk; icon: AppIconName; label: string }> = {
  waiting: { ink: 'neutral', icon: 'status.pending', label: tk('trip.stops.status.waiting') },
  boarded: { ink: 'success', icon: 'status.ok', label: tk('trip.stops.status.boarded') },
  no_show: { ink: 'error', icon: 'absent', label: tk('trip.stops.status.noShow') },
  dropped: { ink: 'success', icon: 'arrived', label: tk('trip.stops.status.dropped') },
};

/** The spoken sentence of a rider's stop after acceptance, one whole key per kind and status (P11). */
const SPOKEN: Record<'pickup' | 'dropoff', Record<StopStatus | 'none', string | undefined>> = {
  pickup: {
    none: tk('trip.stop.pickup.a11y'),
    waiting: tk('trip.stop.pickup.waiting.a11y'),
    boarded: tk('trip.stop.pickup.boarded.a11y'),
    no_show: tk('trip.stop.pickup.noShow.a11y'),
    dropped: undefined,
  },
  dropoff: {
    none: tk('trip.stop.dropoff.a11y'),
    waiting: tk('trip.stop.dropoff.waiting.a11y'),
    boarded: undefined,
    no_show: undefined,
    dropped: tk('trip.stop.dropoff.dropped.a11y'),
  },
};

const KIND = {
  pickup: { word: tk('trip.stops.pickup'), line: tk('trip.stops.line.pickup') },
  dropoff: { word: tk('trip.stops.dropoff'), line: tk('trip.stops.line.dropoff') },
} as const;

const YOU_SPOKEN = {
  pickup: tk('trip.stop.you.pickup.a11y'),
  dropoff: tk('trip.stop.you.dropoff.a11y'),
};

export function StopList({ stops, promise, testID = 'stop-list' }: StopListProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const NODE = 24; // 07 §5.4
  // It grows with the text size on every row, timed or not.
  const { fontScale } = useWindowDimensions();
  const timeWidth = 44 * Math.max(1, fontScale);
  const muted = theme.colors.onSurfaceVariant;

  const rowOf = (stop: StopEntry) => {
    const time = stop.at === undefined ? '' : formatTime(stop.at);
    if (stop.kind === 'origin') {
      return {
        label: stop.name ?? t('trip.stops.departure'),
        line:
          stop.name === undefined
            ? stop.place
            : t('trip.stops.line.departure', { place: stop.place }),
        spoken:
          stop.name === undefined
            ? t('trip.stop.departure.a11y', { place: stop.place, time })
            : t('trip.stop.departure.named.a11y', { name: stop.name, place: stop.place, time }),
      };
    }
    if (stop.kind === 'campus') {
      return {
        label: stop.campus,
        spoken:
          stop.at === undefined
            ? stop.campus
            : t('trip.stop.campus.a11y', { campus: stop.campus, time }),
      };
    }
    const kind = KIND[stop.kind];
    const values = { index: stop.index, time };
    if (stop.who === 'prospect') {
      return {
        label: t('trip.stops.approximate', { area: stop.area }),
        line: t(kind.word),
        spoken:
          stop.at === undefined
            ? t('trip.stop.prospect.noTime.a11y', { index: stop.index, area: stop.area })
            : t('trip.stop.prospect.a11y', { ...values, area: stop.area }),
      };
    }
    if (stop.who === 'you') {
      return {
        label: stop.place,
        line: t(kind.word),
        spoken: t(YOU_SPOKEN[stop.kind], { ...values, place: stop.place }),
        you: true,
      };
    }
    const status = stop.status;
    // A status that does not belong to the kind (a dropped pickup) is read without it.
    const key = SPOKEN[stop.kind][status ?? 'none'] ?? SPOKEN[stop.kind].none ?? '';
    return {
      label: stop.name,
      line: t(kind.line, { place: stop.place }),
      spoken: t(key, { ...values, name: stop.name, place: stop.place }),
      status: status === undefined || SPOKEN[stop.kind][status] === undefined ? undefined : status,
    };
  };

  const nodeOf = (stop: StopEntry) => {
    const round = { width: NODE, height: NODE, borderRadius: theme.radius.full };
    const centred = { alignItems: 'center', justifyContent: 'center' } as const;
    if (stop.kind === 'origin' || stop.kind === 'campus') {
      return (
        <View style={[round, centred, { backgroundColor: theme.colors.primary }]}>
          <AppIcon
            name={stop.kind === 'origin' ? 'pin.driver' : 'campus'}
            size="sm"
            color="onPrimary"
          />
        </View>
      );
    }
    const you = stop.who === 'you';
    const ink = you ? theme.colors.success : theme.colors.primary;
    return (
      <View
        style={[
          centred,
          // The number grows with the text size, so the node grows with it (no cap: 05 §14).
          {
            minWidth: NODE,
            minHeight: NODE,
            paddingHorizontal: theme.space['1'],
            borderRadius: theme.radius.full,
            backgroundColor: theme.colors.surface,
            borderWidth: you ? 3 : 2,
            borderColor: ink,
          },
        ]}
      >
        <AppText role="chip" style={{ color: ink }}>
          {String(stop.index)}
        </AppText>
      </View>
    );
  };

  return (
    <View accessibilityRole="list" testID={testID}>
      {stops.map((stop, at) => {
        const row = rowOf(stop);
        const last = at === stops.length - 1;
        return (
          <View
            key={`${stop.kind}-${String(at)}`}
            accessible
            accessibilityLabel={row.spoken}
            testID={`${testID}-row-${String(at)}`}
            style={{ flexDirection: 'row', gap: theme.space['3'], minHeight: theme.size.touchMin }}
          >
            <View style={{ alignItems: 'center', minWidth: NODE }}>
              {nodeOf(stop)}
              {last ? null : (
                <View style={{ flex: 1, width: 2, backgroundColor: theme.colors.primary }} />
              )}
            </View>
            {/* A time column on every row, so the labels start on one line (the M26 board); the time is
                centred with the node and the column grows with the text size. */}
            <View
              testID={`${testID}-row-${String(at)}-time`}
              style={{
                minWidth: timeWidth,
                minHeight: NODE,
                alignSelf: 'flex-start',
                justifyContent: 'center',
              }}
            >
              {stop.at === undefined ? null : (
                <AppText
                  role="sectionTitle"
                  accessibilityRole="text"
                  style={{ fontVariant: ['tabular-nums'], color: theme.colors.primary }}
                >
                  {formatTime(stop.at)}
                </AppText>
              )}
            </View>
            <View style={{ flex: 1, paddingBottom: theme.space['3'] }}>
              <AppText role="body">{row.label}</AppText>
              {row.line === undefined ? null : (
                <AppText role="secondary" style={{ color: muted }}>
                  {row.line}
                </AppText>
              )}
            </View>
            {row.you === true ? (
              <StatusChip
                ink="success"
                icon="pin.mine"
                label={t('trip.stops.you')}
                testID={`${testID}-row-${String(at)}-you`}
              />
            ) : row.status === undefined ? null : (
              <StatusChip
                ink={STATUS[row.status].ink}
                icon={STATUS[row.status].icon}
                label={t(STATUS[row.status].label)}
                testID={`${testID}-row-${String(at)}-status`}
              />
            )}
          </View>
        );
      })}
      {promise === undefined ? null : (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}
          testID={`${testID}-promise`}
        >
          <AppIcon name="promise.ok" size="md" color="onSurfaceVariant" />
          <AppText role="body" style={{ color: theme.colors.onSurface, flexShrink: 1 }}>
            {t('promise.line', { campus: promise.campus, time: formatTime(promise.at) })}
          </AppText>
        </View>
      )}
    </View>
  );
}
