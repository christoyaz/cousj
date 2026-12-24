// The Emergency button of the trip pages (05 §3; S0-113): the red icon alone, in the back button's shape, read
// as "Emergency". Nothing while features.urgence is off.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton } from '../../../ui';
import { useEmergency } from '../useEmergency';

export function EmergencyButton({ tripId }: { tripId?: string }) {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const { status } = useEmergency();
  if (status !== 'on') return null;
  return (
    <View
      style={{
        position: 'absolute',
        top: top + theme.space['2'],
        end: theme.space['4'],
        borderRadius: theme.radius.full,
        backgroundColor: theme.colors.surface,
      }}
    >
      <AppIconButton
        icon="emergency"
        accessibilityLabel={t('emergency.button.a11y')}
        onPress={() =>
          router.push(
            tripId === undefined ? '/emergency' : { pathname: '/emergency', params: { tripId } },
          )
        }
        color="error"
        outlined
      />
    </View>
  );
}
