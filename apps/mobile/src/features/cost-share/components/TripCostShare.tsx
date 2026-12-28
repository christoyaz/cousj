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
  onShown,
  revision,
}: {
  tripId: string;
  /** M27, before the seat is asked for: the amount is the most this rider would pay. */
  ask?: boolean;
  /** False once nobody else can join, so the amount will not fall. */
  canDrop?: boolean;
  /** The amount now drawn, in cents; undefined while none is (x3 §3.3: M27 sends what was shown). */
  onShown?: (minor: number | undefined) => void;
  /** A new value reads the amount again, keeping the old one drawn until the answer. */
  revision?: number;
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
  }, [tripId, revision]);

  const price = read?.tripId === tripId ? read : null;
  const drawn = price?.perSeatMinor;
  useEffect(() => {
    onShown?.(drawn);
    return () => onShown?.(undefined);
  }, [drawn, onShown]);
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
