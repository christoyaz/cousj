// The Emergency button of the trip pages (05 §3; S0-113): the red icon alone, in the back button's shape, read
// as "Emergency". Nothing while features.urgence is off.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton } from '../../../ui';
import { useEmergency } from '../useEmergency';

export function EmergencyButton({
  tripId,
  entry = 'trip',
}: {
  tripId?: string;
  /** emergencyEntry's answer for the trip page it sits on. */
  entry?: 'hidden' | 'trip' | 'plain';
}) {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const { status } = useEmergency();
  if (status !== 'on' || entry === 'hidden') return null;
  const withTrip = entry === 'trip' ? tripId : undefined;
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
            withTrip === undefined
              ? '/emergency'
              : { pathname: '/emergency', params: { tripId: withTrip } },
          )
        }
        color="error"
        outlined
      />
    </View>
  );
}
