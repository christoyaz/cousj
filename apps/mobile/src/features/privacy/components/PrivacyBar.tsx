// The top bar of the privacy pages (05 §3.2: cards): the back control, named "Back" (07 §5.12), and the
// page's title as its header, navy on Android and the label colour on the iPhone (07 §5.12, S0-62), as M66's.
import { Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppText, useSmallBarMinHeight } from '../../../ui';

export interface PrivacyBarProps {
  title: string;
  onBack: () => void;
  testID: string;
}

export function PrivacyBar({ title, onBack, testID }: PrivacyBarProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const barMinHeight = useSmallBarMinHeight();
  return (
    <View
      testID={testID}
      style={{
        paddingTop: top,
        minHeight: barMinHeight,
        paddingHorizontal: theme.space['1'],
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space['1'],
      }}
    >
      <AppIconButton
        icon="back"
        accessibilityLabel={t('common.back.a11y')}
        onPress={onBack}
        testID={`${testID}-back`}
      />
      <AppText
        role="screenTitle"
        style={{
          flex: 1,
          color: Platform.OS === 'ios' ? theme.colors.onSurface : theme.colors.primary,
        }}
      >
        {title}
      </AppText>
    </View>
  );
}
