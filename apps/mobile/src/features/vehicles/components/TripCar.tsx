// The trip's car under its driver (05 M26, M35, M36; review-log X1-2, X1-11): the colour and the car, and the plate only
// when the server gives it (a confirmed, boarded or completed seat). A trip with no car, the extra off and a failed read
// all show nothing: the trip page never waits on the car.
import { getTrip, getTripVehicle, type TripVehicle } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { getSupabase } from '../../../lib/supabase';
import { useAppTheme } from '../../../theme/theme';
import { AppIcon, AppText } from '../../../ui';
import { formatPlate } from '../car';
import { useCarLine } from '../useCarLine';
import { READ_TIMEOUT_MS } from '../useMyVehicles';

export function TripCar({
  tripId,
  onCard = false,
  onlyDriver,
}: {
  tripId: string;
  onCard?: boolean;
  /** A card that names a person: the car shows only when this member drives the trip. */
  onlyDriver?: string;
}) {
  const theme = useAppTheme();
  const carLine = useCarLine();
  const [read, setRead] = useState<{ tripId: string; car: TripVehicle | null } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
    let live = true;
    const drives = async () => {
      if (onlyDriver === undefined) return true;
      const { data, error } = await getTrip(getSupabase(), tripId, abort.signal);
      return error === null && 'driver' in data && data.driver?.id === onlyDriver;
    };
    void drives()
      .then(async (yes) => {
        if (!yes) return;
        const result = await getTripVehicle(getSupabase(), tripId, abort.signal);
        if (live && result.error === null) setRead({ tripId, car: result.data.car });
      })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [tripId, onlyDriver]);

  const car = read?.tripId === tripId ? read.car : null;
  if (car === null) return null;
  const name = carLine(car);
  const line = car.plate === null ? name : `${name} · ${formatPlate(car.plate)}`;
  // M35's lines carry an icon and sit inside the card's own gutter.
  if (onCard) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
        <AppIcon name="car.details" size="sm" />
        <AppText
          testID="trip.car"
          role="secondary"
          style={{ flex: 1, color: theme.colors.onSurface }}
        >
          {line}
        </AppText>
      </View>
    );
  }
  return (
    <AppText
      testID="trip.car"
      role="secondary"
      style={{ color: theme.colors.onSurfaceVariant, paddingHorizontal: tokens.layout.gutter }}
    >
      {line}
    </AppText>
  );
}
