// The cost share under a trip's driver (05 M26; x3-pricing-impact §4.2). The amount is the server's; nothing is worked
// out here. Cost sharing off, a trip the member may not see and a failed read all show nothing: the trip page never
// waits on it.
import { getTripPrices, type TripPrice } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { getSupabase } from '../../../lib/supabase';
import { useAppTheme } from '../../../theme/theme';
import { AppText } from '../../../ui';
import { costLine } from '../line';
import { HowCalculated } from './HowCalculated';

const READ_TIMEOUT_MS = 10_000;

export function TripCostShare({
  tripId,
  ask = false,
  canDrop = true,
}: {
  tripId: string;
  /** M27, before the seat is asked for: the amount is the most this rider would pay. */
  ask?: boolean;
  /** False once nobody else can join, so the amount will not fall. */
  canDrop?: boolean;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [read, setRead] = useState<TripPrice | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
    let live = true;
    void Promise.resolve()
      .then(() => getTripPrices(getSupabase(), [tripId], abort.signal))
      .then((result) => {
        if (live && result.error === null) setRead(result.data[0] ?? null);
      })
      .catch(() => undefined)
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [tripId]);

  const price = read?.tripId === tripId ? read : null;
  if (price === null) return null;

  return (
    <View
      testID="trip.cost_share"
      style={ask ? undefined : { paddingHorizontal: tokens.layout.gutter }}
    >
      <AppText role="body" style={{ color: theme.colors.onSurface }}>
        {costLine(t, price, { ask, canDrop })}
      </AppText>
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {t('costShare.indicative')}
      </AppText>
      {ask ? null : <HowCalculated tripId={tripId} />}
    </View>
  );
}
