// M61 when the sign-in again gave another account than the one being deleted (05 §6.13 step 2; B43): nothing was
// requested. It says so, and its one button signs this phone out (the member then lands on the sign-in page).
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText } from '../../../ui';

export interface DifferentAccountScreenProps {
  busy: boolean;
  onSignOut: () => void;
}

export function DifferentAccountScreen({ busy, onSignOut }: DifferentAccountScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View
      testID="privacy-delete-other-account"
      style={{
        flex: 1,
        justifyContent: 'center',
        gap: theme.space['4'],
        paddingHorizontal: theme.space['4'],
        paddingTop: top + theme.space['4'],
        paddingBottom: bottom + theme.space['4'],
        backgroundColor: theme.colors.surface,
      }}
    >
      <AppText
        role="screenTitle"
        accessibilityRole="header"
        style={{ color: theme.colors.onSurface }}
      >
        {t('privacy.delete.differentAccountTitle')}
      </AppText>
      <AppText role="body" style={{ color: theme.colors.onSurface }}>
        {t('privacy.delete.differentAccount')}
      </AppText>
      <AppButton
        label={t('privacy.delete.signOut')}
        onPress={onSignOut}
        disabled={busy}
        testID="privacy-delete-other-account-signout"
      />
    </View>
  );
}
