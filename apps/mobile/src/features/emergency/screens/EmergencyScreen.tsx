// M50 Emergency (05 M50 as amended by S0-127): three white cards, each a red disc with the service's icon, the
// service and its number in red; Share trip details as an outlined button (only for a trip); no promise of
// monitoring, and never the word "SOS". The pure screen: the route calls, shares and navigates.
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tk } from '@cousj/i18n';
import type { EmergencyNumber } from '@cousj/schemas';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppIcon,
  AppIconButton,
  AppText,
  Card,
  StatusStrip,
  useSmallBarMinHeight,
} from '../../../ui';

const ICONS: Record<string, AppIconName> = {
  '112': 'service.police',
  '140': 'service.redCross',
  '125': 'service.civilDefence',
};

// The three known services are named in the app's own words; a number the server adds keeps the server's label.
const NAMES: Record<string, string> = {
  '112': tk('emergency.police'),
  '140': tk('emergency.redCross'),
  '125': tk('emergency.civilDefence'),
};

export interface EmergencyScreenProps {
  numbers: readonly EmergencyNumber[];
  /** Null when the screen was not opened from a trip. */
  share: { onPress: () => void; busy: boolean } | null;
  shareFailed: boolean;
  onCall: (number: string) => void;
  onBack: () => void;
}

export function EmergencyScreen({
  numbers,
  share,
  shareFailed,
  onCall,
  onBack,
}: EmergencyScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const barMinHeight = useSmallBarMinHeight();
  return (
    <View testID="emergency" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        style={{
          paddingTop: top,
          minHeight: barMinHeight,
          paddingHorizontal: theme.space['1'],
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['1'],
        }}
      >
        <AppIconButton icon="back" accessibilityLabel={t('common.back')} onPress={onBack} />
        <AppText role="screenTitle" accessibilityRole="header" style={{ flex: 1 }}>
          {t('emergency.title')}
        </AppText>
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: theme.space['4'],
          paddingBottom: bottom + theme.space['4'],
          gap: theme.space['3'],
        }}
      >
        {numbers.map(({ number, label: served }) => {
          const known = NAMES[number];
          const label = known === undefined ? served : t(known);
          return (
            <Card
              // The page is white, so the call card needs its edge.
              outlined
              key={number}
              onPress={() => onCall(number)}
              accessibilityLabel={t('emergency.call.a11y', { label, number })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
                <View
                  style={{
                    width: theme.size.touchMin,
                    height: theme.size.touchMin,
                    borderRadius: theme.radius.full,
                    backgroundColor: theme.colors.error,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AppIcon name={ICONS[number] ?? 'call'} color="onError" />
                </View>
                <AppText role="cardTitle" style={{ flex: 1, color: theme.colors.error }}>
                  {t('emergency.call', { label, number })}
                </AppText>
              </View>
            </Card>
          );
        })}
        {share === null ? null : (
          <AppButton
            label={t('emergency.share')}
            variant="tertiary"
            onPress={share.onPress}
            loading={share.busy}
          />
        )}
        {shareFailed ? <StatusStrip kind="error" text={t('emergency.share.failed')} /> : null}
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('emergency.footer')}
        </AppText>
      </ScrollView>
    </View>
  );
}
