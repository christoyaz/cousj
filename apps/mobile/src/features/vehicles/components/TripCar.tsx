// M26's car line under the driver row (05 M26; review-log X1-2, X1-11): the colour and the car, and the plate only
// when the server gives it (a confirmed or boarded passenger). A trip with no car, the extra off and a failed read
// all show nothing: the trip page never waits on the car.
import { getTripVehicle, type TripVehicle } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getSupabase } from '../../../lib/supabase';
import { useAppTheme } from '../../../theme/theme';
import { AppText } from '../../../ui';
import { carName, formatPlate } from '../car';
import { CATEGORY_KEYS, COLOUR_KEYS } from '../keys';
import { READ_TIMEOUT_MS } from '../useMyVehicles';

export function TripCar({ tripId }: { tripId: string }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [read, setRead] = useState<{ tripId: string; car: TripVehicle | null } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
    let live = true;
    void getTripVehicle(getSupabase(), tripId, abort.signal)
      .then((result) => {
        if (live && result.error === null) setRead({ tripId, car: result.data.car });
      })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [tripId]);

  const car = read?.tripId === tripId ? read.car : null;
  if (car === null) return null;
  const name = t('vehicles.trip.car', {
    colour: t(COLOUR_KEYS[car.colour]),
    car: carName(car, t(CATEGORY_KEYS[car.category])),
  });
  return (
    <AppText
      testID="trip.car"
      role="secondary"
      style={{ color: theme.colors.onSurfaceVariant, paddingHorizontal: tokens.layout.gutter }}
    >
      {car.plate === null ? name : `${name} · ${formatPlate(car.plate)}`}
    </AppText>
  );
}
