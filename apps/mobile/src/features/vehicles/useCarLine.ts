// A car in one line, "Grey Toyota Yaris" (05 M19, M26; review-log X1-11).
import { useTranslation } from 'react-i18next';
import { carName } from './car';
import { CATEGORY_KEYS, COLOUR_KEYS } from './keys';

type Car = {
  make: string;
  model: string;
  category: keyof typeof CATEGORY_KEYS;
  colour: keyof typeof COLOUR_KEYS;
};

export function useCarLine(): (car: Car) => string {
  const { t } = useTranslation();
  return (car) =>
    t('vehicles.trip.car', {
      colour: t(COLOUR_KEYS[car.colour]),
      car: carName(car, t(CATEGORY_KEYS[car.category])),
    });
}
