// SeatStepper (07 §5.2; 05 §4.6's Stepper): − value + for the seats a driver offers, 1 to 4. For the screen
// reader it is one adjustable control, named by its label, with increment and decrement actions and its
// value read as "2 seats"; − and + are 48 dp AppIconButtons for touch, − disabled at 1 and + at 4. M30 raises
// the floor to the seats already booked (`min`; B36).
import { AccessibilityInfo, Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppIconButton } from './AppIconButton';
import { AppText } from './AppText';

export const SEATS_MIN = 1;
export const SEATS_MAX = 4;

export interface SeatStepperProps {
  label: string;
  value: number;
  onChange: (seats: number) => void;
  /** The fewest seats allowed, SEATS_MIN by default: on M30, the seats already booked (05 M30). */
  min?: number;
  testID?: string;
}

export function SeatStepper({
  label,
  value,
  onChange,
  min = SEATS_MIN,
  testID = 'seat-stepper',
}: SeatStepperProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const step = (by: number) => {
    const next = value + by;
    if (next >= min && next <= SEATS_MAX) onChange(next);
  };
  // A press of − or + moves nothing the screen reader is on: iOS is told, Android has the live region.
  // (The adjustable actions read the new value by themselves.)
  const press = (by: number) => {
    const next = value + by;
    if (next < min || next > SEATS_MAX) return;
    step(by);
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(t('common.seats.value', { count: next }));
    }
  };
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{
        min,
        max: SEATS_MAX,
        now: value,
        text: t('common.seats.value', { count: value }),
      }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'increment') step(1);
        if (event.nativeEvent.actionName === 'decrement') step(-1);
      }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['2'] }}
    >
      <AppIconButton
        icon="stepper.decrease"
        color="primary"
        outlined
        strongEdge
        accessibilityLabel={t('common.seats.decrease.a11y')}
        disabled={value <= min}
        onPress={() => press(-1)}
        testID={`${testID}-decrease`}
      />
      <AppText
        role="tripTime"
        accessibilityLiveRegion="polite"
        style={{ minWidth: theme.space['7'], textAlign: 'center', color: theme.colors.onSurface }}
      >
        {String(value)}
      </AppText>
      <AppIconButton
        icon="stepper.increase"
        color="primary"
        outlined
        strongEdge
        accessibilityLabel={t('common.seats.increase.a11y')}
        disabled={value >= SEATS_MAX}
        onPress={() => press(1)}
        testID={`${testID}-increase`}
      />
    </View>
  );
}
