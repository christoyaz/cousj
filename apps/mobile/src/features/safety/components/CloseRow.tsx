// The way out of a safety page that draws no sheet yet (loading, failed): the stack has no header (07 §9), so the
// page carries a Close at its top end, as M35 does. It takes its own row, so the content never lies over it.
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton } from '../../../ui';

export function CloseRow({ onClose }: { onClose: () => void }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: top, paddingHorizontal: theme.space['1'], alignItems: 'flex-end' }}>
      <AppIconButton
        icon="decline"
        accessibilityLabel={t('common.close')}
        onPress={onClose}
        color="onSurface"
      />
    </View>
  );
}
