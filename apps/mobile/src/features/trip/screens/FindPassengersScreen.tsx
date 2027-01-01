// M28 Find passengers, the driver's sheet over the map (05 M28 as amended by S0-104, §4.9; 08 V-9; B32 part
// M28-P3): a full map with the driver's route and each matching passenger's AREA (never the exact point), the
// three-height sheet under it, and the bar. Peek: "{{n}} passengers match" and the best match's row; half: the
// other rows; full: the rows with their notes. A tap on a row or on a badge selects it (the first by default; a
// selection that is gone after a read falls back to the first). The areas given to the map are one memoized
// array. Fed by props, calls no server, and reads no coordinate aloud or into a log.
// The bar's primary is "Invite {{name}}" for the chosen row (B32 part P4b; disabled while it is sent or already
// invited); « Back to my trip » is the empty state's action (07 §5.11). A stop that breaks the promise asks
// "Invite anyway?" (a ConfirmSheet); a sent invite is a snackbar just above the sheet and the next match is chosen;
// a refusal is a line above the bar. The rows show the cheap estimate only: the amber "min after your promise"
// comes from the invite quote at Invite time (decided 18 Dec, docs/notes/b32-m28-sheet.md). Fed by props.
import type { DriverTrip } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { formatDate, formatTime } from '../../../lib/time';
import { driverTripMap, TripRouteMap } from '../../../map';
import { useAppTheme } from '../../../theme/theme';
import {
  ActionBar,
  AppIconButton,
  AppSnackbar,
  AppText,
  ConfirmSheet,
  EmptyState,
  ErrorState,
} from '../../../ui';
import { AppBottomSheet, type SheetIndex } from '../../../ui/AppBottomSheet';
import { useAnnounce } from '../../../ui/useAnnounce';
import { pinAreas, selectedPinId } from '../find-passengers';
import type { useInviteAction } from '../useInviteAction';
import type { PassengerPinsQuery } from '../usePassengerPins';
import { PassengerPinRow } from './PassengerPinRow';
import { OfflineNotice } from '../../connection';

const REF = 'M28';

export interface FindPassengersScreenProps {
  trip: DriverTrip;
  /** The pin read: ready, still loading, or failed (not_found is the route's). */
  query: Exclude<PassengerPinsQuery, { status: 'notFound' }>;
  /** The Invite action of the driver's trip (useInviteAction). */
  invite: ReturnType<typeof useInviteAction>;
  /** Try again after a failed read: it reads once more (the call is rate-limited). */
  onRetry: () => void;
  onBack: () => void;
  /** Opens Help from a failed read (07 §5.9). */
  onHelp: () => void;
}

export function FindPassengersScreen({
  trip,
  query,
  invite,
  onRetry,
  onBack,
  onHelp,
}: FindPassengersScreenProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const [sheetIndex, setSheetIndex] = useState<SheetIndex>(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  const [full, setFull] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const edge = tokens.layout.gutter;
  const map = useMemo(() => driverTripMap(trip), [trip]);
  const pins = useMemo(() => (query.status === 'ready' ? query.pins : []), [query]);
  const selected = selectedPinId(pins, chosen);
  const areas = useMemo(
    () => pinAreas(pins, selected, (time) => t('map.chip.by', { time })),
    [pins, selected, t],
  );
  const failure = query.status === 'error' ? errorText(query.error, REF) : null;
  const chosenPin = pins.find((p) => p.id === selected);
  const { sent, late } = invite;
  // The last notice stays as the snackbar's text and key while it fades out, so it is not remounted hidden.
  const [shown, setShown] = useState(sent);
  if (sent !== null && sent !== shown) setShown(sent);
  const refusal =
    invite.failure === null || invite.failure.kind === 'tripGone'
      ? null
      : invite.failure.kind === 'gone'
        ? { key: tk('trip.passengers.gone'), params: {} }
        : errorText(invite.failure.error, REF);
  // iOS has no live region, so the refusal is announced there, over what the reader is saying
  useAnnounce(refusal === null ? null : t(refusal.key, refusal.params), { interrupt: true });
  const day = formatDate(new Date(trip.departureAt));

  // After a sent invite the next match that is not invited yet is chosen, once for each notice.
  const chosenFor = useRef<object | null>(null);
  useEffect(() => {
    if (sent === null || chosenFor.current === sent) return;
    chosenFor.current = sent;
    setChosen(pins.find((p) => !p.invited)?.id ?? sent.pinId);
  }, [sent, pins]);

  const row = (index: number) => {
    const pin = pins[index];
    return pin === undefined ? null : (
      <PassengerPinRow
        key={pin.id}
        testID={`find-passengers.row.${pin.id}`}
        pin={pin}
        selected={pin.id === selected}
        showNote={full}
        onSelect={() => setChosen(pin.id)}
      />
    );
  };

  const peek = (
    <View
      style={{ paddingHorizontal: edge, paddingBottom: theme.space['3'], gap: theme.space['2'] }}
    >
      <OfflineNotice loaded={query.status === 'ready'} />
      {query.status === 'loading' ? (
        <AppText role="body">{t('trip.passengers.loading')}</AppText>
      ) : null}
      {failure === null || query.status !== 'error' ? null : (
        <ErrorState
          text={t(failure.key, failure.params)}
          onRetry={onRetry}
          onHelp={onHelp}
          retrying={query.retrying}
          testID="find-passengers.error"
        />
      )}
      {query.status === 'ready' && pins.length === 0 ? (
        <EmptyState
          icon="pin.other"
          text={t('trip.passengers.empty')}
          testID="find-passengers.empty"
        />
      ) : null}
      {pins.length > 0 ? (
        <>
          <AppText role="cardTitle">{t('trip.passengers.summary', { count: pins.length })}</AppText>
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {trip.direction === 'to_campus'
              ? t('trip.passengers.line.to', {
                  date: day,
                  campus: trip.campus.shortName,
                  time: formatTime(new Date(trip.departureAt)),
                })
              : t('trip.passengers.line.from', {
                  date: day,
                  campus: trip.campus.shortName,
                  time: formatTime(new Date(trip.departureAt)),
                })}
          </AppText>
          {row(0)}
        </>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: theme.colors.surface }}>
      {map === null ? null : (
        <TripRouteMap
          data={map}
          sheetHeight={sheetHeight}
          sheetIndex={sheetIndex}
          requestAreas={areas}
          onSelectArea={setChosen}
        />
      )}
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
      <AppBottomSheet
        name={t('sheet.name.passengers.a11y')}
        testID="find-passengers.sheet"
        onIndexChange={(index: SheetIndex, height) => {
          setSheetHeight(height);
          setSheetIndex(index);
          setFull(index === 2);
        }}
        peek={peek}
        bar={
          <View>
            {refusal === null ? null : (
              <View
                accessibilityLiveRegion="polite"
                style={{ paddingHorizontal: edge, paddingBottom: theme.space['2'] }}
              >
                <AppText role="secondary" style={{ color: theme.colors.error }}>
                  {t(refusal.key, refusal.params)}
                </AppText>
              </View>
            )}
            <ActionBar
              testID="find-passengers.action"
              primary={
                chosenPin === undefined
                  ? { label: t('trip.passengers.back'), onPress: onBack, icon: 'back' }
                  : {
                      icon: 'action.invite',
                      label: t('trip.passengers.invite', {
                        name: `${chosenPin.passenger.firstName} ${chosenPin.passenger.lastName}`,
                      }),
                      onPress: () => invite.invite(chosenPin),
                      loading: invite.busy,
                      disabled: chosenPin.invited,
                    }
              }
            />
          </View>
        }
      >
        <View style={{ paddingHorizontal: edge, gap: theme.space['1'] }}>
          {pins.slice(1).map((_pin, index) => row(index + 1))}
        </View>
      </AppBottomSheet>
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', start: edge, end: edge, bottom: sheetHeight }}
      >
        <AppSnackbar
          // One showing for each sent invite: a second one inside the first's time is announced and counted afresh.
          key={shown?.pinId ?? 'none'}
          testID="find-passengers.sent"
          visible={sent !== null}
          message={t('trip.passengers.sent', { name: shown?.name ?? '' })}
          onDismiss={invite.clearSent}
        />
      </View>
      <ConfirmSheet
        testID="find-passengers.late"
        visible={late !== null}
        title={t('trip.passengers.late.title')}
        body={
          late === null || late.quote.latestArrivalAt === null
            ? undefined
            : t('trip.passengers.late.body', {
                name: `${late.pin.passenger.firstName} ${late.pin.passenger.lastName}`,
                campus: trip.campus.shortName,
                time: formatTime(new Date(late.quote.arrivalAt)),
                minutes: Math.ceil((late.quote.lateByS ?? 0) / 60),
                promise: formatTime(new Date(late.quote.latestArrivalAt)),
              })
        }
        confirm={{
          label: t('trip.passengers.late.confirm'),
          icon: 'accept',
          onPress: invite.confirmLate,
        }}
        cancelLabel={t('common.cancel')}
        onCancel={invite.cancelLate}
      />
    </View>
  );
}
