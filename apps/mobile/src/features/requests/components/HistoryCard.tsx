// A History card (05 M13 History, 7 days; the S8-Requests board): the initials, the full name with the
// check when earned, and one line for how it ended. Not pressable: the board draws no chevron.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppText, Card } from '../../../ui';
import { formatDate } from '../../../lib/time';
import type { HistoryItem } from '../types';
import { MemberRow } from './parts';

export function HistoryCard({ item }: { item: HistoryItem }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const line =
    item.outcome === 'acceptedByThem'
      ? t('requests.history.accepted', { date: formatDate(new Date(item.at)) })
      : item.outcome === 'expired'
        ? t('requests.status.expired')
        : t('requests.status.withdrawnAuto');
  return (
    <Card testID={`history-${item.id}`}>
      {/* Nothing to press: the name and how it ended are one stop. */}
      <View accessible>
        <MemberRow member={item.otherMember}>
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {line}
          </AppText>
        </MemberRow>
      </View>
    </Card>
  );
}
