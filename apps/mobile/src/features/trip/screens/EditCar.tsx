// M30's car (B57, X1; 03 §3.8): the driver's own cars, the ride's one checked. Nothing for a driver without a car,
// while the cars are not read, or while the extra is off (the page leaves this out).
import { useEffect } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppText, RadioRow } from '../../../ui';
import { CATEGORY_KEYS, COLOUR_KEYS, carName, useMyVehicles } from '../../vehicles';

export function EditCar({
  value,
  onChange,
  disabled,
  onShown,
}: {
  /** The car chosen, else the ride's own; null for a ride with none. */
  value: string | null;
  onChange: (vehicleId: string) => void;
  disabled: boolean;
  /** Whether the cars are on screen: a car the driver cannot see is never sent. */
  onShown: (shown: boolean) => void;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { state } = useMyVehicles();
  const shown = state.status === 'ready' && state.cars.length > 0;
  useEffect(() => onShown(shown), [shown, onShown]);
  if (state.status !== 'ready' || state.cars.length === 0) return null;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('trip.edit.car')}>
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {t('trip.edit.car')}
      </AppText>
      {state.cars.map((car) => (
        <RadioRow
          key={car.id}
          testID={`trip.edit.car.${car.id}`}
          label={t('trip.edit.car.option', {
            car: carName(car, t(CATEGORY_KEYS[car.category])),
            colour: t(COLOUR_KEYS[car.colour]),
          })}
          checked={car.id === value}
          disabled={disabled}
          onPress={() => onChange(car.id)}
        />
      ))}
    </View>
  );
}
