// "What CoUSJ keeps about you" (05 M58's list, which its first row opens: S0-126 K2; the S11-Privacy board):
// each kind of data with how long it is kept, plain text with nothing to press, each kind read with its time
// as one item. The times follow 08 §20.7's retention jobs and 05 M58 as amended: the profile while the
// account exists; trips and bookings kept without the member's name after 12 months (the pseudonymisation
// job); chats read-only 7 days after the trip (S0-126) and deleted after 30 days unless a report holds them;
// live positions never stored, only a trip's start, end and arrival. Static: get_privacy_summary() (B43's
// second wave) would return the same lines. The money line comes with the wallet (X6, off).
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppText } from '../../../ui';
import { PrivacyBar } from '../components/PrivacyBar';

/** Each kind of data and how long it is kept. */
const KEPT = [
  [tk('privacy.keeps.profile'), tk('privacy.keeps.profile.time')],
  [tk('privacy.keeps.home'), tk('privacy.keeps.home.time')],
  [tk('privacy.keeps.trips'), tk('privacy.keeps.trips.time')],
  [tk('privacy.keeps.chats'), tk('privacy.keeps.chats.time')],
  [tk('privacy.keeps.live'), tk('privacy.keeps.live.time')],
] as const;

export interface WhatWeKeepScreenProps {
  onBack: () => void;
}

export function WhatWeKeepScreen({ onBack }: WhatWeKeepScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  return (
    <View testID="privacy-kept" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <PrivacyBar title={t('privacy.row.whatWeKeep')} onBack={onBack} testID="privacy-kept-bar" />
      <ScrollView
        contentContainerStyle={{
          paddingTop: theme.space['2'],
          paddingBottom: bottom + theme.space['6'],
        }}
      >
        {KEPT.map(([kind, time]) => (
          <View
            key={kind}
            accessible
            accessibilityLabel={[t(kind), t(time)].join(', ')}
            style={{
              minHeight: tokens.layout.listRowTwoLine,
              justifyContent: 'center',
              paddingHorizontal: tokens.layout.gutter,
              paddingVertical: theme.space['2'],
            }}
          >
            <AppText role="body" style={{ color: theme.colors.onSurface }}>
              {t(kind)}
            </AppText>
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t(time)}
            </AppText>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
