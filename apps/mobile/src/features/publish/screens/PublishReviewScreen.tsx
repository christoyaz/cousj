// M20, the review (05 M20, S0-102, S0-103; the S7-Seats F1 board): the top bar ("3 of 3"), the route's map
// when the caller has one (PublishReviewRoute draws the quote's route), the facts as rows (where
// the trip starts and ends, the day, the times, the seats), the visibility notice and Publish. The facts are
// the form's, drawn as 05 M20 lists them: the driver's point and the campus, "Leave 07:25 · at CST by 08:05"
// or "Leave CST at 17:30", the seats. While the publish runs, Publish is busy and pressed again does nothing
// (the route sends one idempotency key per Publish, 05 M20 Accept). The car is X1's (B57); no price or instant booking before
// B71 and B90.
import { tokens } from '@cousj/design-tokens';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { ActionBar, AppText, ListRow } from '../../../ui';
import { PublishTopBar } from '../components/PublishTopBar';
import type { PublishForm } from '../form';
import { beirutInstant, weekdayName, type LocalDate } from '../when';

export interface PublishReviewScreenProps {
  form: PublishForm;
  /** The chosen campus's row. */
  campus: { code: string; short_name: string };
  /** The route's small map, when the page has one. */
  map?: ReactNode;
  /** The car the publish sends, in one line (X1); left out without one. */
  car?: string;
  /** One seat's cost share as a line; absent while cost sharing is off. */
  cost?: string;
  /** The draft holds a car that cannot be shown yet: Publish waits, so nothing is sent unseen. */
  carUnread?: boolean;
  /** Set when that read failed: the page says so, and a press reads again. */
  onCarsRetry?: () => void;
  /** Set when the draft's car can no longer be sent: the page says so, and a press goes back to choose. */
  onCarGone?: () => void;
  /** The publish is running. */
  publishing?: boolean;
  /** The first date shown; a weekly trip inside the lead starts a week after the chosen day. */
  firstDay?: LocalDate;
  onBack: () => void;
  onPublish: () => void;
}

/** One fact: its small muted caption over the value. */
function Fact({ caption, value }: { caption?: string; value: string }) {
  const theme = useAppTheme();
  return (
    <View style={{ gap: theme.space['1'], minHeight: tokens.layout.listRowOneLine }}>
      {caption === undefined ? null : (
        <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
          {caption}
        </AppText>
      )}
      <AppText role="body" style={{ color: theme.colors.onSurface }}>
        {value}
      </AppText>
    </View>
  );
}

export function PublishReviewScreen({
  form,
  campus,
  map,
  car,
  carUnread = false,
  cost,
  onCarsRetry,
  onCarGone,
  publishing = false,
  firstDay = form.day,
  onBack,
  onPublish,
}: PublishReviewScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const toCampus = form.direction === 'to_campus';
  const place = form.place?.label ?? '';
  const leaveAt = form.leaveAt ?? '';
  const date = formatDate(beirutInstant(firstDay, '12:00'));
  // A weekly trip reads "Tue 15 Dec, then every Tuesday" (05 S0-103).
  const day = form.repeat ? t('publish.review.repeat', { date, day: weekdayName(form.day) }) : date;
  const times = toCampus
    ? t('publish.review.times.to', {
        time: leaveAt,
        campusCode: campus.code,
        promise: form.arriveBy ?? '',
      })
    : t('publish.review.times.from', { campusCode: campus.code, time: leaveAt });

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <PublishTopBar step={3} onBack={onBack} />
      <ScrollView contentContainerStyle={{ padding: tokens.layout.gutter, gap: theme.space['4'] }}>
        {map}
        {toCampus ? (
          <>
            <Fact caption={t('route.from.start')} value={place} />
            <Fact caption={t('route.to.campus')} value={campus.short_name} />
          </>
        ) : (
          <>
            <Fact caption={t('route.from.campus')} value={campus.short_name} />
            <Fact caption={t('route.to.destination')} value={place} />
          </>
        )}
        <Fact value={day} />
        <Fact value={times} />
        <Fact value={t('common.seats.value', { count: form.seats })} />
        {car === undefined ? null : <Fact value={car} />}
        {cost === undefined ? null : (
          <View>
            <Fact caption={t('costShare.perSeat')} value={cost} />
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('costShare.indicative')}
            </AppText>
          </View>
        )}
        {onCarsRetry === undefined ? null : (
          <ListRow
            testID="publish-car-error"
            title={t('vehicles.error')}
            supporting={t('vehicles.form.searchAgain')}
            onPress={onCarsRetry}
          />
        )}
        {onCarGone === undefined ? null : (
          <ListRow
            testID="publish-car-gone"
            title={t('publish.review.carGone')}
            onPress={onCarGone}
          />
        )}
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('publish.visibility_notice')}
        </AppText>
      </ScrollView>
      <ActionBar
        primary={{
          label: t('publish.review.publish'),
          icon: 'action.publish',
          onPress: () => {
            if (!publishing) onPublish();
          },
          loading: publishing,
          disabled: carUnread,
        }}
        testID="publish-review-action"
      />
    </View>
  );
}
