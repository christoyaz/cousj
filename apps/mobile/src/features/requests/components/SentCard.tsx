// A Sent card (05 M13, S0-99, S0-107, S0-109; the S8-Requests board "Sent and History"): my ride request
// (the day, the trip, the pill "Waiting for invites", Remove my request), or a request I sent to a driver or an
// invite I sent to a passenger
// (the other member's full name, the day and campus, the pill "Pending", Withdraw). No deadline is shown and the
// card opens nothing; its one control is the red text action at its foot, busy while its call runs. The
// confirmation before Remove my request (S0-99) belongs to the caller.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppText, Card } from '../../../ui';
import { formatDate, formatTime } from '../../../lib/time';
import type { SentItem } from '../types';
import { CardFoot, MemberRow, StatePill } from './parts';

interface SentCardProps {
  item: SentItem;
  /** Remove my request for the ride request, Withdraw for a request. */
  onAction: () => void;
  busy: boolean;
}

export function SentCard({ item, onAction, busy }: SentCardProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const secondary = { color: theme.colors.onSurfaceVariant };

  if (item.kind === 'rideRequest') {
    const route = { area: item.area, campus: item.campus, time: formatTime(new Date(item.at)) };
    return (
      <Card testID={`sent-${item.id}`}>
        <View style={{ gap: theme.space['1'] }}>
          <AppText role="cardTitle" style={{ color: theme.colors.onSurface }}>
            {t('requests.sent.rideRequest.title', { date: formatDate(new Date(item.at)) })}
          </AppText>
          <AppText role="secondary" style={secondary}>
            {item.direction === 'to_campus'
              ? t('requests.sent.rideRequest.route.to', route)
              : t('requests.sent.rideRequest.route.from', route)}
          </AppText>
          <StatePill label={t('requests.sent.rideRequest.waiting')} />
        </View>
        <CardFoot label={t('requests.sent.rideRequest.remove')} onPress={onAction} busy={busy} />
      </Card>
    );
  }

  const title = {
    date: formatDate(new Date(item.trip.departureAt)),
    campusCode: item.trip.campusCode,
  };
  return (
    <Card testID={`sent-${item.id}`}>
      <MemberRow member={item.otherMember}>
        <AppText role="secondary" style={secondary}>
          {item.kind === 'invite'
            ? item.trip.direction === 'to_campus'
              ? t('requests.sent.invite.title.to', title)
              : t('requests.sent.invite.title.from', title)
            : item.trip.direction === 'to_campus'
              ? t('requests.sent.request.title.to', title)
              : t('requests.sent.request.title.from', title)}
        </AppText>
        <StatePill label={t('requests.status.pending')} />
      </MemberRow>
      <CardFoot label={t('requests.sent.withdraw')} onPress={onAction} busy={busy} />
    </Card>
  );
}
