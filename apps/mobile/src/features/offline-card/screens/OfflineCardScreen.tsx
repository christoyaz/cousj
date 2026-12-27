// M70, the offline trip card (05 M70, the board; review-log X7-6): the saved ride and when it was saved. Pure.
// Not yet here: the car (X1) and the quick messages, which need the durable chat queue (05 §9.3).
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import type { TFunction } from 'i18next';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime, formatTimeRange, pickupRange } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppText, Card, EmptyState, Skeleton, StatusStrip } from '../../../ui';
import type { OfflineCard } from '../card';

export function tripLine(card: OfflineCard, date: string, t: TFunction): string {
  const key = card.direction === 'to_campus' ? tk('offlineCard.to') : tk('offlineCard.from');
  return t(key, { date, campus: card.campus });
}

export interface OfflineCardScreenProps {
  /** Undefined while reading, null with none saved. */
  card: OfflineCard | null | undefined;
  offline: boolean;
}

export function OfflineCardScreen({ card, offline }: OfflineCardScreenProps) {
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
  const time = formatTime(savedAt);
  let savedLine = offline
    ? t('offlineCard.saved.offline', { time })
    : t('offlineCard.saved.online', { time });
  if (savedDay !== formatDate(new Date())) {
    savedLine = offline
      ? t('offlineCard.savedOn.offline', { date: savedDay, time })
      : t('offlineCard.savedOn.online', { date: savedDay, time });
  }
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
      <StatusStrip kind="neutral" text={savedLine} />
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
                  passenger.pickupLabel === null || toCampus
                    ? passenger.pickupLabel
                    : t('offlineCard.dropoff.line', { place: passenger.pickupLabel }),
                ]
                  .filter((part) => part !== null)
                  .join(' · '),
                String(index),
              ),
            )
          )}
        </View>
      </Card>
    </ScrollView>
  );
}
