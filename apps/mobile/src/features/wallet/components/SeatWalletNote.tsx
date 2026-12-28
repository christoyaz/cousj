// M27's money lines while paid rides are on (05 §4.7 TEST MODE, M27's X6 balance check; X6): under the seat's price,
// the TEST MODE strip, the balance, and a warning when it does not cover the price. Anything else (the extra off,
// no test wallet, paid rides off, a failed read) shows nothing: asking for a seat never waits on it.
import { getWalletSummary, type WalletSummary } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useFeatureFlag } from '../../../lib/feature-flags';
import { getSupabase } from '../../../lib/supabase';
import { withinLimit } from '../../../lib/within-limit';
import { useAppTheme } from '../../../theme/theme';
import { AppText, StatusStrip } from '../../../ui';
import { usd } from '../../cost-share';

export function SeatWalletNote({ priceMinor }: { priceMinor: number }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const flag = useFeatureFlag('wallet');
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  useEffect(() => {
    if (flag.state !== 'on') return undefined;
    const controller = new AbortController();
    let live = true;
    void withinLimit((signal) => getWalletSummary(getSupabase(), signal), controller).then(
      (result) => {
        if (live && result.error === null) setSummary(result.data);
      },
    );
    return () => {
      live = false;
      controller.abort();
    };
  }, [flag.state]);

  if (summary === null || !summary.eligible || !summary.paidRides) return null;
  return (
    <View testID="trip.request.wallet" style={{ gap: theme.space['2'] }}>
      <StatusStrip kind="test" text={t('wallet.testBanner')} />
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {t('wallet.seat.available', {
          value: t('wallet.amount', { value: `$${usd(summary.availableMinor)}` }),
        })}
      </AppText>
      {summary.availableMinor < priceMinor ? (
        <StatusStrip kind="warning" text={t('errors.insufficient_funds')} />
      ) : null}
    </View>
  );
}
