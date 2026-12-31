// The way to M57 from the trip page (05 M26, M57): a link, then a sheet that reads the figures when it opens. A read
// that fails says so and offers another try; cost sharing switched off meanwhile leaves the sheet to close.
import { getTripPriceBreakdown, type TripPriceBreakdown } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { getSupabase } from '../../../lib/supabase';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, ModalSheet } from '../../../ui';
import { SheetTitle } from '../../../ui/SheetTitle';
import { PriceReceipt } from './PriceReceipt';

const READ_TIMEOUT_MS = 10_000;

function Figures({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{
    attempt: number;
    price: TripPriceBreakdown | null | 'failed';
  } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
    let live = true;
    void Promise.resolve()
      .then(() => getTripPriceBreakdown(getSupabase(), tripId, abort.signal))
      .then((result) => (result.error === null ? result.data.price : ('failed' as const)))
      .catch(() => 'failed' as const)
      .then((price) => {
        clearTimeout(timer);
        if (live) setRead({ attempt, price });
      });
    return () => {
      live = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [tripId, attempt]);

  if (read?.attempt !== attempt) {
    return <AppText role="body">{t('costShare.how.loading')}</AppText>;
  }
  if (read.price === 'failed') {
    return (
      <>
        <AppText role="body">{t('costShare.how.failed')}</AppText>
        <AppButton
          variant="tertiary"
          size="lg"
          label={t('common.tryAgain')}
          onPress={() => setAttempt((n) => n + 1)}
        />
      </>
    );
  }
  return read.price === null ? (
    <AppText role="body">{t('costShare.how.failed')}</AppText>
  ) : (
    <PriceReceipt price={read.price} />
  );
}

export function HowCalculated({ tripId }: { tripId: string }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <AppButton
        variant="tertiary"
        size="lg"
        label={t('costShare.how.title')}
        onPress={() => setOpen(true)}
        testID="trip.cost_share.how"
      />
      <ModalSheet visible={open} onDismiss={() => setOpen(false)} testID="price.sheet">
        <View
          style={{
            backgroundColor: theme.colors.surface,
            paddingHorizontal: tokens.layout.gutter,
            // No top padding: the sheet's 48 dp handle row is the gap (issue 1418, system-9).
            paddingBottom: theme.space['4'],
            gap: theme.space['4'],
          }}
        >
          <SheetTitle title={t('costShare.how.title')} />
          {open ? <Figures key={tripId} tripId={tripId} /> : null}
          <AppButton
            variant="tertiary"
            size="lg"
            label={t('common.close')}
            onPress={() => setOpen(false)}
          />
        </View>
      </ModalSheet>
    </>
  );
}
