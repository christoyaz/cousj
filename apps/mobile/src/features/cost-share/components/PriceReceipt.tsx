// M57, "How is this calculated?" (05 M57, S0-130; x3-pricing-impact §4.2): the server's figures as a receipt, one line
// per factor. Nothing is worked out here; only the peak factor is written as a percentage.
import type { TripPriceBreakdown } from '@cousj/api-client';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { formatDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppText } from '../../../ui';
import { lbp, usd } from '../amount';

function Line({ label, value, under }: { label: string; value: string; under?: string }) {
  const theme = useAppTheme();
  return (
    <View accessible style={{ flexDirection: 'row', gap: theme.space['4'] }}>
      <View style={{ flex: 1 }}>
        <AppText role="body">{label}</AppText>
        {under === undefined ? null : (
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {under}
          </AppText>
        )}
      </View>
      <AppText role="body" style={{ flexShrink: 1, maxWidth: '60%' }}>
        {value}
      </AppText>
    </View>
  );
}

export function PriceReceipt({ price }: { price: TripPriceBreakdown }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { working, car, fuel, passengers } = price;
  // The amount the line on the trip page says: a settled one, else never more than the rider was held to.
  const shown = price.finalMinor ?? Math.min(price.perSeatMinor, price.lockedMinor ?? Infinity);
  const perSeat =
    price.state === 'unavailable' && shown === 0
      ? t('costShare.unavailable')
      : shown === 0
        ? t('costShare.free')
        : t('costShare.usd', { amount: usd(shown) });
  const peak = working === null ? 0 : Math.round((working.peakFactor - 1) * 100);
  return (
    <View testID="price.receipt" style={{ gap: theme.space['3'] }}>
      {working === null ? null : (
        <>
          <Line
            label={t('costShare.how.distance')}
            value={t('costShare.how.km', { km: (working.distanceM / 1000).toFixed(1) })}
          />
          <Line
            label={
              working.energyUnit === 'l'
                ? t('costShare.how.consumption')
                : t('costShare.how.energy')
            }
            under={car === null ? undefined : `${car.make} ${car.model} ${String(car.year)}`}
            value={
              working.energyUnit === 'l'
                ? t('costShare.how.litres', { amount: working.energyPer100km.toFixed(1) })
                : t('costShare.how.kwh', { amount: working.energyPer100km.toFixed(1) })
            }
          />
          <Line
            label={
              working.energyUnit === 'l' ? t('costShare.how.fuel') : t('costShare.how.electricity')
            }
            under={
              fuel === null
                ? undefined
                : fuel.source === 'admin'
                  ? t('costShare.how.entered', { date: dateOf(fuel.effectiveOn) })
                  : t('costShare.how.official', { date: dateOf(fuel.effectiveOn) })
            }
            value={
              working.energyUnit === 'l'
                ? t('costShare.how.per20l', { amount: lbp(working.energyPriceLbp) })
                : t('costShare.how.perKwh', { amount: lbp(working.energyPriceLbp) })
            }
          />
          {peak <= 0 ? null : (
            <Line
              label={t('costShare.how.peak')}
              under={t('costShare.how.peakWhy')}
              value={t('costShare.how.percent', { percent: peak })}
            />
          )}
          {passengers === null ? null : (
            <Line
              label={t('costShare.how.sharedBy')}
              under={t('costShare.how.sharedWho', {
                count: passengers,
                weight: working.driverWeight,
              })}
              value={t('costShare.how.shares', { shares: passengers + working.driverWeight })}
            />
          )}
        </>
      )}
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: theme.colors.outline,
          paddingTop: theme.space['3'],
        }}
      >
        <Line label={t('costShare.perSeat')} value={perSeat} />
      </View>
      {/* A maximum only: the server does not say whether it or the formula set the amount. */}
      {price.driverMode === 'lowered' && working !== null && shown > 0 ? (
        <AppText role="secondary">{t('costShare.how.lowered')}</AppText>
      ) : null}
      {/* Only beside the quote itself: the server folds a lower lock or final amount into it and sends no minimum. */}
      {working?.minimumApplied === true &&
      price.driverMode !== 'lowered' &&
      price.finalMinor === null &&
      (price.lockedMinor === null || price.lockedMinor > shown) &&
      shown > 0 ? (
        <AppText role="secondary">{t('costShare.how.minimum')}</AppText>
      ) : null}
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {t('costShare.how.rules')}
      </AppText>
    </View>
  );
}

const dateOf = (day: string) => formatDate(new Date(`${day}T12:00:00Z`));
