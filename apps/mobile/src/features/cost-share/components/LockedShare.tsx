// The most a seat would cost the member it is offered to (05 M29; x3-pricing-impact §4.2). The amount is the server's;
// cost sharing off and a failed read show nothing, so the answer never waits on it.
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useAppTheme } from '../../../theme/theme';
import { AppText } from '../../../ui';
import { lockedLine } from '../line';
import { useTripCosts } from '../useTripCosts';

export function LockedShare({ tripId }: { tripId: string }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const price = useTripCosts([tripId]).get(tripId);
  const line = price === undefined ? null : lockedLine(t, price);
  if (line === null) return null;
  return (
    <View testID="request.cost_share">
      <AppText role="body" style={{ color: theme.colors.onSurface }}>
        {line}
      </AppText>
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {t('costShare.indicative')}
      </AppText>
    </View>
  );
}
