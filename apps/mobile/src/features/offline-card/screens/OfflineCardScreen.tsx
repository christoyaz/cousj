// M70, the offline trip card (05 M70, the board; review-log X7-6): the saved ride and when it was saved. Pure.
// Under it, the first quick replies to the driver (05 M70). Not yet here: the car (X1).
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import type { TFunction } from 'i18next';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime, formatTimeRange, pickupRange } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppText, Card, EmptyState, QuickReplies, Skeleton, StatusStrip } from '../../../ui';
import type { OfflineCard } from '../card';

export function tripLine(card: OfflineCard, date: string, t: TFunction): string {
  const key = card.direction === 'to_campus' ? tk('offlineCard.to') : tk('offlineCard.from');
  return t(key, { date, campus: card.campus });
}

export interface OfflineCardScreenProps {
  /** Undefined while reading, null with none saved. */
  card: OfflineCard | null | undefined;
  offline: boolean;
  /** The quick messages to the driver; absent when there is no chat to send them to. */
  quick?: {
    to: string;
    replies: readonly { code: string; label: string }[];
    onSend: (code: string) => void;
    sending: boolean;
    /** What became of the last one tapped. */
    note: string | null;
  };
}

export function OfflineCardScreen({ card, offline, quick }: OfflineCardScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const page = {
    flexGrow: 1,
    padding: tokens.layout.gutter,
    gap: theme.space['4'],
  };
  if (card === undefined) {
    return (
      <View style={page}>
        <Skeleton screen={t('offlineCard.title')} rows={4} />
      </View>
    );
  }
  if (card === null) {
    return (
      <View style={[page, { justifyContent: 'center' }]}>
        <EmptyState icon="car.details" text={t('offlineCard.empty')} testID="offline-card.empty" />
      </View>
    );
  }
  const departs = new Date(card.departsAt);
  // The day too when it was not saved today, or yesterday's time would read as this morning's.
  const savedAt = new Date(card.savedAt);
  const savedDay = formatDate(savedAt);
  const saved = {
    time:
      savedDay === formatDate(new Date())
        ? formatTime(savedAt)
        : t('offlineCard.saved.on', { date: savedDay, time: formatTime(savedAt) }),
  };
  const toCampus = card.direction === 'to_campus';
  let headline = t('offlineCard.leaves', { time: formatTime(departs) });
  if (card.side === 'riding' && toCampus && card.pickupAt !== null) {
    const { from, to } = pickupRange(
      new Date(card.pickupAt),
      card.promisedAt === null ? undefined : new Date(card.promisedAt),
    );
    headline = t('offlineCard.pickupAt', { range: formatTimeRange(from, to) });
  }
  const field = (label: string, value: string, key: string = label) => (
    <View key={key} accessible style={{ gap: theme.space['1'] }}>
      {value === '' ? (
        <AppText role="body" style={{ color: theme.colors.onSurface }}>
          {label}
        </AppText>
      ) : (
        <>
          <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
            {label}
          </AppText>
          <AppText role="body" style={{ color: theme.colors.onSurface }}>
            {value}
          </AppText>
        </>
      )}
    </View>
  );
  return (
    <ScrollView contentContainerStyle={page}>
      <StatusStrip
        kind="neutral"
        text={[
          t(offline ? tk('offlineCard.saved.offline') : tk('offlineCard.saved.online'), saved),
          offline && quick !== undefined ? t('offlineCard.quick.offline') : null,
        ]
          .filter((part) => part !== null)
          .join(' ')}
      />
      <Card>
        <View style={{ gap: theme.space['3'] }}>
          <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
            {tripLine(card, formatDate(departs), t)}
          </AppText>
          <AppText role="screenTitle" style={{ color: theme.colors.onSurface }}>
            {headline}
          </AppText>
          {card.side === 'riding' ? (
            <>
              {field(
                t(toCampus ? tk('offlineCard.pickup') : tk('offlineCard.dropoff')),
                card.pickupLabel,
              )}
              {card.latestArrivalAt === null
                ? null
                : field(
                    t('offlineCard.arrivesBy'),
                    t('offlineCard.arrivesBy.value', {
                      time: formatTime(new Date(card.latestArrivalAt)),
                      campus: card.campus,
                    }),
                  )}
              {card.driverName === null ? null : field(t('offlineCard.driver'), card.driverName)}
            </>
          ) : (
            card.passengers.map((passenger, index) =>
              field(
                passenger.name,
                [
                  passenger.pickupAt === null ? null : formatTime(new Date(passenger.pickupAt)),
                  passenger.pickupLabel,
                ]
                  .filter((part) => part !== null)
                  .join(' · '),
                String(index),
              ),
            )
          )}
        </View>
      </Card>
      {quick === undefined ? null : (
        <View style={{ gap: theme.space['1'] }}>
          <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('offlineCard.quick.to', { name: quick.to })}
          </AppText>
          <View style={{ marginHorizontal: -theme.space['4'] }}>
            <QuickReplies replies={quick.replies} onSend={quick.onSend} disabled={quick.sending} />
          </View>
          {quick.note === null ? null : (
            <AppText
              role="body"
              accessibilityLiveRegion="polite"
              style={{ color: theme.colors.onSurface }}
            >
              {quick.note}
            </AppText>
          )}
        </View>
      )}
    </ScrollView>
  );
}
