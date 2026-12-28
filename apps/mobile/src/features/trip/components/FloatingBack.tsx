// 05 §4.9 (S0-66): the round Back that floats over a map page's top corner, on the pages with no header (M23, M26).
import { tokens } from '@cousj/design-tokens';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton } from '../../../ui';

export function FloatingBack({ onBack, testID }: { onBack: () => void; testID: string }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  return (
    <View
      style={{
        position: 'absolute',
        top: top + theme.space['2'],
        start: tokens.layout.gutter,
        borderRadius: theme.radius.full,
        backgroundColor: theme.colors.surface,
      }}
    >
      <AppIconButton
        icon="back"
        color="onSurface"
        outlined
        accessibilityLabel={t('common.back.a11y')}
        onPress={onBack}
        testID={testID}
      />
    </View>
  );
}
