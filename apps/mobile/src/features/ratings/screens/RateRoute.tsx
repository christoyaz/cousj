// M48's route (05 §3.2 `(app)/rate/[bookingId]`; B75): the ride comes from list_pending_ratings, so only a ride still
// open to rate shows the form; anything else says so. After sending it says the rating stays hidden and goes back; after
// one or two stars it offers a private report instead (M62, filed with the rating as its source).
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppSnackbar, AppText, ErrorState, Skeleton, useAnnounce } from '../../../ui';
import { RateScreen } from './RateScreen';
import { usePendingRatings } from '../usePendingRatings';
import { useSubmitRating } from '../useSubmitRating';

/** The reference errors.unknown shows: this screen's id (05 §4.4). */
const REF = 'M48';

export function RateRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { query, refetch } = usePendingRatings(true);
  const { submitting, submit } = useSubmitRating();
  const { bottom } = useSafeAreaInsets();
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const [sent, setSent] = useState<{
    offerReport: boolean;
    revealed: boolean;
    already?: boolean;
  } | null>(null);

  const loaded = query.status !== 'loading' && query.status !== 'error';
  const ride = loaded ? query.rides.find((r) => r.bookingId === bookingId) : undefined;
  const closed = loaded && ride === undefined ? t('ratings.rate.closed') : null;
  const hidden =
    ride === undefined || sent === null
      ? null
      : sent.already
        ? t('ratings.rate.already')
        : sent.revealed
          ? t('ratings.rate.sent')
          : t('ratings.rate.hidden', { name: ride.other.name });
  const offered = hidden !== null && sent?.offerReport === true;
  // Nothing moves the screen reader to these words; without the offer, the snackbar says its own (07 §9.2).
  useAnnounce(closed);
  useAnnounce(offered ? hidden : null);
  useAnnounce(offered ? t('ratings.rate.report.ask') : null);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const page = (children: React.ReactNode) => (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        backgroundColor: theme.colors.surface,
        paddingHorizontal: theme.space['4'],
        gap: theme.space['4'],
      }}
    >
      {children}
    </View>
  );

  if (query.status === 'loading')
    return page(<Skeleton screen={t('ratings.rate.loading')} rows={1} />);
  if (query.status === 'error') {
    const message = errorText(query.error, REF);
    return page(
      <ErrorState
        text={t(message.key, message.params)}
        onRetry={refetch}
        onHelp={() => router.push('/help')}
        testID="rate.error"
      />,
    );
  }
  if (ride === undefined) {
    return page(
      <>
        <AppText role="body" accessibilityLiveRegion="polite">
          {closed}
        </AppText>
        <AppButton label={t('common.done')} onPress={leave} />
      </>,
    );
  }
  if (sent !== null && hidden !== null) {
    if (sent.offerReport) {
      return page(
        <>
          <AppText role="body" accessibilityLiveRegion="polite">
            {hidden}
          </AppText>
          <AppText role="cardTitle" accessibilityLiveRegion="polite">
            {t('ratings.rate.report.ask')}
          </AppText>
          <AppButton
            label={t('ratings.rate.report.open')}
            // Replaced, so leaving the report does not come back to this offer.
            onPress={() =>
              router.replace(`/report/new?subject=user&id=${ride.other.userId}&from=rating`)
            }
          />
          <AppButton variant="text" label={t('common.done')} onPress={leave} />
        </>,
      );
    }
    return page(
      <View
        style={{
          position: 'absolute',
          start: theme.space['0'],
          end: theme.space['0'],
          bottom: bottom + theme.space['4'],
        }}
      >
        <AppSnackbar visible message={hidden} onDismiss={leave} />
      </View>,
    );
  }
  return (
    <RateScreen
      ride={ride}
      submitting={submitting}
      refusal={refusal}
      onSkip={leave}
      onDone={(rating) => {
        setRefusal(undefined);
        void submit({ bookingId: ride.bookingId, ...rating }).then((result) => {
          if (result === null) return;
          if (result.ok) {
            setSent(result.rating);
            return;
          }
          // An answer lost on the way: the rating is in, so this is done, not a refusal to show.
          if (result.error.code === 'duplicate_request') {
            setSent({ offerReport: rating.stars <= 2, revealed: false, already: true });
            return;
          }
          const message = errorText(result.error, REF);
          setRefusal(t(message.key, message.params));
        });
      }}
    />
  );
}
