// M40's money lines for a passenger (05 M40, §4.7; X6): the TEST MODE strip and what is still held for this ride.
// It says neither who gets the money nor how much: a late driver, an absent one and a fuller car each change that,
// and the hold alone does not tell. Anything else (the extra off, nothing held, a failed read) shows nothing.
import { listWalletHolds, type WalletHold } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useFeatureFlag } from '../../../lib/feature-flags';
import { getSupabase } from '../../../lib/supabase';
import { withinLimit } from '../../../lib/within-limit';
import { useAppTheme } from '../../../theme/theme';
import { AppText, StatusStrip } from '../../../ui';
import { usd } from '../../cost-share';

export function ArrivalWalletNote({
  tripId,
  revision,
}: {
  tripId: string;
  /**
   * The result the sheet shows: a new one reads the holds again. That is a contest sent, withdrawn or decided,
   * and the host's clock tick, so a hold settled meanwhile goes away too.
   */
  revision?: unknown;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const flag = useFeatureFlag('wallet');
  const [holds, setHolds] = useState<WalletHold[]>([]);
  useEffect(() => {
    if (flag.state !== 'on') return undefined;
    const controller = new AbortController();
    let live = true;
    void withinLimit((signal) => listWalletHolds(getSupabase(), signal), controller).then(
      (result) => {
        if (live && result.error === null) setHolds(result.data);
      },
    );
    return () => {
      live = false;
      controller.abort();
    };
  }, [flag.state, tripId, revision]);

  const held = holds.find((row) => row.tripId === tripId);
  if (held === undefined) return null;
  const amount = t('wallet.amount', { value: `$${usd(held.amountMinor)}` });
  const line = held.disputed
    ? t('wallet.arrival.review', { amount })
    : t('wallet.arrival.held', { amount });
  return (
    <View testID="wrapup.wallet" style={{ gap: theme.space['2'] }}>
      <StatusStrip kind="test" text={t('wallet.testBanner')} />
      <AppText role="body" style={{ color: theme.colors.onSurface }}>
        {line}
      </AppText>
    </View>
  );
}
