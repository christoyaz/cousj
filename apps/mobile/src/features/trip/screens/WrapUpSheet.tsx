// M40, the wrap-up, as a sheet over the trip (05 M40, S0-116, A2): the title "Arrived at CST 07:52" (a header, where
// focus goes), then one line for each seat: the driver sees every rider by full name and the mark, with the result
// ("6 min after your promise: a late-arrival mark"); a passenger reads their own seat's result ("8 min after the
// promise"), with no name. Done is its one button out; Android's Back does the same. Fed by props: the host reads the server and holds the open
// state. A seat the viewer may contest (M41) carries a text button, "Contest the mark" for the driver and
// "Something's wrong?" for a passenger; a seat the viewer's own contest holds under review carries "Withdraw the
// contest" (M41 writes withdraw_contest). "Rate <name>" leads to M48 for a ride still to rate (X4). Not here yet
// (owed): the money line (X6), behind its own step.
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { useState, type Ref } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText, StatusStrip } from '../../../ui';
import { VerifiedBadge } from '../../../ui/VerifiedBadge';
import { sheetTitleRole } from '../../../ui/SheetTitle';
import type { ContestOffer } from '../contest';
import type { LineTone, WrapUpView, WrapUpViewer } from '../trip-wrap-up';
import type { WrapUpQuery } from '../useWrapUp';

const REF = 'M40';
const CONTEST_LINK = {
  driver: tk('wrapup.contest.driver'),
  passenger: tk('wrapup.contest.rider'),
};

export interface WrapUpSheetProps {
  /** What the sheet shows: null while the read is on its way or has failed. */
  view: WrapUpView | null;
  /** The read's state, for the loading line and the failure. */
  query: WrapUpQuery;
  /** The title when the read has not answered: the trip's own words. */
  fallbackTitle: string;
  onRetry: () => void;
  onDone: () => void;
  /** Who reads the sheet: the contest link is worded for the side that contests. */
  viewer: WrapUpViewer;
  /** The link of a seat that may be contested was pressed. */
  onContest: (offer: ContestOffer) => void;
  /** The viewer takes back a contest they opened (M41): the write runs, and what the server refused, translated. */
  onWithdraw: (disputeId: string) => void;
  withdrawing?: boolean;
  withdrawError?: string | undefined;
  /** The title's header, where the host moves focus once the sheet is open. */
  titleRef?: Ref<View>;
  /** The rides of this trip still to rate (M48), by the other member's full name. */
  toRate?: readonly { bookingId: string; name: string }[];
  onRate?: ((bookingId: string) => void) | undefined;
}

function Line({ tone, text }: { tone: LineTone; text: string }) {
  const theme = useAppTheme();
  const ink =
    tone === 'ok'
      ? theme.colors.success
      : tone === 'neutral'
        ? theme.colors.onSurfaceVariant
        : theme.colors.error;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
      {tone === 'ok' ? <AppIcon name="status.ok" size="sm" color="success" /> : null}
      {tone === 'late' ? <AppIcon name="promise.risk" size="sm" color="error" /> : null}
      {tone === 'bad' ? <AppIcon name="status.error" size="sm" color="error" /> : null}
      <AppText role="secondary" style={{ flexShrink: 1, color: ink }}>
        {text}
      </AppText>
    </View>
  );
}

export function WrapUpSheet({
  view,
  query,
  fallbackTitle,
  onRetry,
  onDone,
  viewer,
  onContest,
  onWithdraw,
  withdrawing = false,
  withdrawError,
  titleRef,
  toRate = [],
  onRate,
}: WrapUpSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  // The dispute whose withdrawal waits for a second tap: it cannot be undone (one contest per mark, ever).
  const [confirming, setConfirming] = useState<string | null>(null);
  const title = view === null ? fallbackTitle : t(view.title.key, view.title.params);
  // The campus's code is what fits the title; a screen reader still says its name.
  const spoken = view?.title.spoken === undefined ? title : t(view.title.key, view.title.spoken);
  const failure = query.status === 'error' ? errorText(query.error, REF) : null;
  return (
    <ScrollView
      testID="wrapup"
      accessibilityLabel={spoken}
      style={{ backgroundColor: theme.colors.surface }}
      contentContainerStyle={{
        paddingHorizontal: tokens.layout.gutter,
        // No top padding: the sheet's 48 dp handle row is the gap (issue 1418, system-9).
        paddingBottom: theme.space['4'],
        gap: theme.space['4'],
      }}
    >
      {/* Paper's Text gives its ref no node to focus, so the header is a View around the title. */}
      <View ref={titleRef} accessible accessibilityRole="header" accessibilityLabel={spoken}>
        <AppText role={sheetTitleRole()} accessibilityRole="none" style={{ textAlign: 'auto' }}>
          {title}
        </AppText>
      </View>
      {query.status === 'loading' ? (
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('wrapup.loading')}
        </AppText>
      ) : null}
      {failure === null || query.status !== 'error' ? null : (
        <StatusStrip
          kind="error"
          text={t(failure.key, failure.params)}
          onPress={onRetry}
          action="retry"
          busy={query.retrying}
          testID="wrapup.error"
        />
      )}
      {withdrawError === undefined ? null : (
        <StatusStrip kind="error" text={withdrawError} testID="wrapup.withdraw.refusal" />
      )}
      {view !== null && view.seats.length === 0 ? (
        <AppText role="body">{t('wrapup.empty')}</AppText>
      ) : null}
      {view?.seats.map((seat) => (
        <View key={seat.bookingId} style={{ gap: theme.space['1'] }} testID="wrapup.seat">
          {seat.rider === null ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
              <AppText
                role="cardTitle"
                accessibilityLabel={
                  seat.rider.verified
                    ? `${seat.rider.name}, ${t('common.verified')}`
                    : seat.rider.name
                }
                style={{ flexShrink: 1 }}
              >
                {seat.rider.name}
              </AppText>
              <VerifiedBadge verified={seat.rider.verified} variant="inline" decorative />
            </View>
          )}
          <Line tone={seat.line.tone} text={t(seat.line.key, seat.line.params)} />
          {seat.contest === null ? null : (
            <AppButton
              variant="text"
              label={t(CONTEST_LINK[viewer])}
              accessibilityLabel={
                seat.rider === null
                  ? undefined
                  : t('wrapup.contest.driver.a11y', { name: seat.rider.name })
              }
              onPress={() => onContest(seat.contest as ContestOffer)}
              testID="wrapup.contest"
            />
          )}
          {seat.withdraw === null ? null : confirming === seat.withdraw.disputeId ? (
            <View style={{ gap: theme.space['1'] }} testID="wrapup.withdraw.confirm.panel">
              <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                {t('wrapup.withdraw.note')}
              </AppText>
              <AppButton
                label={t('wrapup.withdraw.confirm')}
                accessibilityLabel={
                  seat.rider === null
                    ? undefined
                    : t('wrapup.withdraw.confirm.a11y', { name: seat.rider.name })
                }
                loading={withdrawing}
                onPress={() => {
                  if (!withdrawing && seat.withdraw !== null) onWithdraw(seat.withdraw.disputeId);
                }}
                testID="wrapup.withdraw.confirm"
              />
              <AppButton
                variant="text"
                label={t('wrapup.withdraw.keep')}
                disabled={withdrawing}
                onPress={() => setConfirming(null)}
                testID="wrapup.withdraw.keep"
              />
            </View>
          ) : (
            <AppButton
              variant="text"
              label={t('wrapup.withdraw')}
              accessibilityLabel={
                seat.rider === null
                  ? undefined
                  : t('wrapup.withdraw.a11y', { name: seat.rider.name })
              }
              onPress={() => setConfirming(seat.withdraw?.disputeId ?? null)}
              testID="wrapup.withdraw"
            />
          )}
        </View>
      ))}
      {toRate.map((ride) => (
        <AppButton
          key={ride.bookingId}
          variant="text"
          label={t('wrapup.rate', { name: ride.name })}
          onPress={() => onRate?.(ride.bookingId)}
          testID="wrapup.rate"
        />
      ))}
      <AppButton size="lg" label={t('common.done')} onPress={onDone} testID="wrapup.done" />
    </ScrollView>
  );
}
