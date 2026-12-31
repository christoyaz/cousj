// M16, the publish route and time (05 M16; M18's time and rules on it since S0-100; S0-101; the S7-Route and
// S7-Time boards): the top bar ("1 of 3"), the driver's RouteCard, the day chips with no caption, the time
// fields of the direction ("Leave at" and "At {{campus}} by", or "Leave {{campus}} at"), the usual drive
// once the route has one, and Next, off until the step is complete and no field is in error. draft.ts's
// faults show under their field in 05's copy (S0-101). The campus row opens the CampusPicker on this page;
// with no campus yet the card shows that row empty and the time fields, whose labels name the campus, wait
// for it. The usual drive sits under the promise: to a campus only, and not while a time is in error (the
// S7-Time error frames). Fed by props: the form and its dispatch, the active campuses,
// the clock (`now`) and the settings; the point comes from M17 (B27) and the drive time from `trip-quote`.
// Next also waits for the quote (`quotePending`); a quote that was refused or failed says why under the route
// card, with Try again when asking again can help, unless a time field already has its own fault. With no campus
// the point row opens the campus list. A draft's day gone by in Beirut moves to today. The "Every week" switch sits under the times once the campus is chosen (S0-101): on, its line names the day's
// weekday and says holidays are skipped. Not built here: Next's arrow (no icon
// token). A missing campus, point or time has no sentence: the empty row or field shows it.
import { tokens } from '@cousj/design-tokens';
import type { TFunction } from 'i18next';
import { useEffect, useState, type Dispatch } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { useAnnounce } from '../../../ui/useAnnounce';
import {
  AppIcon,
  ActionBar,
  AppButton,
  AppText,
  CampusPicker,
  DateChips,
  ErrorState,
  RouteCard,
  SwitchRow,
  TimeField,
  type CampusOption,
} from '../../../ui';
import { PublishTopBar } from '../components/PublishTopBar';
import { pickerTime, type DraftTimeField, type DraftTimeIssue, type PublishRules } from '../draft';
import {
  canLeaveRouteStep,
  routeStepIssues,
  type PublishForm,
  type PublishFormAction,
} from '../form';
import {
  beirutDate,
  beirutInstant,
  isoWeekday,
  publishDays,
  weekdayName,
  type LocalDate,
} from '../when';

/** `trip.publish_horizon` (03 §1.6): the chips offer today and the 7 days after it. */
export const PUBLISH_HORIZON_DAYS = 7;

export interface PublishRouteScreenProps {
  form: PublishForm;
  dispatch: Dispatch<PublishFormAction>;
  /** The active `campuses` rows. */
  campuses: readonly CampusOption[];
  recentCampusIds?: readonly string[];
  /** The campus read failed: the campus page shows this in place of its empty list (05 §4.1 S-ERR). */
  campusError?: { text: string; retrying: boolean; onRetry: () => void; onHelp: () => void };
  now: Date;
  rules: PublishRules;
  /** The quote's `duration_s`, once `trip-quote` has answered. */
  usualDurationS?: number;
  /** The quote has not answered with one yet: Next waits. */
  quotePending?: boolean;
  /** Why there is no quote, already translated; `onRetry` where asking again can help. */
  quoteProblem?: { text: string; onRetry?: () => void };
  /** False while the next page covers this one, which then says the quote's failure itself. */
  focused?: boolean;
  /** The campus list is being opened. */
  onOpenCampuses?: () => void;
  onPressPlace: () => void;
  onBack: () => void;
  onNext: () => void;
  /** The campus list is open over the step; held by the caller so Android's Back can close it. */
  choosingCampus?: boolean;
  onChoosingCampus?: (open: boolean) => void;
}

/** A field's first fault in words. */
function fieldError(
  issues: readonly DraftTimeIssue[],
  field: DraftTimeField,
  t: TFunction,
  driveKnown: boolean,
  day: LocalDate,
  leaveAt: string | null,
  rules: PublishRules,
): string | undefined {
  // A time is named only when the field would take it: on the chosen day, inside the local window.
  const { start, end } = rules.localTimeWindow;
  const offered = (at: Date) => {
    const time = formatTime(at);
    return beirutDate(at) === day && time >= start && time <= end;
  };
  for (const issue of issues) {
    if (issue.field !== field) continue;
    if (issue.code === 'horizon_exceeded') {
      if (issue.rule === 'horizon') {
        if (!offered(issue.latest)) return t('errors.horizon_exceeded');
        return t('publish.time.leaveAt.tooFar', {
          days: issue.days,
          latest: formatTime(issue.latest),
        });
      }
      if (!offered(issue.earliest)) return t('publish.time.leaveAt.tooSoon');
      return t('errors.horizon_exceeded.min_lead', {
        minutes: issue.minutes,
        earliest: formatTime(issue.earliest),
      });
    }
    if (issue.code === 'promise_impossible') {
      // Before the route has a usual drive, the minutes would read 0 and no time can be named.
      if (!driveKnown || !offered(issue.earliest)) return t('errors.promise_impossible');
      return t('errors.promise_impossible.drive', {
        minutes: issue.minutes,
        earliest: formatTime(issue.earliest),
      });
    }
    if (issue.rule === 'max_promise_span' && leaveAt !== null) {
      const latest = new Date(
        beirutInstant(day, leaveAt).getTime() + rules.maxPromiseSpanHours * 3_600_000,
      );
      // Past the window's end, the window is what refuses the time: its sentence follows.
      if (!offered(latest)) continue;
      return t('publish.time.latestArrival.tooLate', {
        hours: rules.maxPromiseSpanHours,
        latest: formatTime(latest),
      });
    }
    return t('publish.time.outsideWindow', { start, end });
  }
  return undefined;
}

export function PublishRouteScreen({
  form,
  dispatch,
  campuses,
  recentCampusIds,
  campusError,
  now,
  rules,
  usualDurationS,
  quotePending = false,
  quoteProblem,
  focused = true,
  onOpenCampuses,
  onPressPlace,
  onBack,
  onNext,
  choosingCampus: held,
  onChoosingCampus,
}: PublishRouteScreenProps) {
  const { bottom } = useSafeAreaInsets();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [own, setOwn] = useState(false);
  const choosingCampus = held ?? own;
  const setChoosingCampus = onChoosingCampus ?? setOwn;
  const campus = campuses.find((row) => row.id === form.campusId);
  const today = beirutDate(now);
  useEffect(() => {
    if (form.day >= today) return;
    // A weekly draft keeps its weekday: the same day of the coming week, never just "today".
    const next = form.repeat
      ? publishDays(now, PUBLISH_HORIZON_DAYS).find(
          (day) => isoWeekday(day) === isoWeekday(form.day),
        )
      : today;
    if (next !== undefined) dispatch({ type: 'day', day: next });
  }, [form.day, form.repeat, now, today, dispatch]);
  const openCampuses = () => {
    setChoosingCampus(true);
    onOpenCampuses?.();
  };
  // No campus, or one that left the list: M17 has nowhere to start from.
  const noCampus = form.campusId === null || (campuses.length > 0 && campus === undefined);

  const issues = routeStepIssues(form, now, rules, usualDurationS);
  // iOS has no live regions: the line under the route card is said when it appears (07 §9.2).
  useAnnounce(
    !focused || quoteProblem === undefined || issues.length > 0 ? null : quoteProblem.text,
  );
  if (choosingCampus) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <PublishTopBar step={1} onBack={() => setChoosingCampus(false)} />
        {campusError !== undefined ? (
          <ErrorState
            text={campusError.text}
            onRetry={campusError.onRetry}
            onHelp={campusError.onHelp}
            retrying={campusError.retrying}
            testID="publish-campus-error"
          />
        ) : (
          // One tap picks a campus while the search keyboard is up (React Native's default spends it).
          // Keyed apart from the form's: React would else keep one scroll view, scrolled where the list was.
          <ScrollView
            key="campuses"
            keyboardShouldPersistTaps="handled"
            testID="publish-campus-scroll"
            contentContainerStyle={{ paddingBottom: bottom }}
          >
            <CampusPicker
              campuses={campuses}
              recentIds={recentCampusIds}
              selectedId={form.campusId}
              onSelect={(campusId) => {
                dispatch({ type: 'campus', campusId });
                setChoosingCampus(false);
              }}
              testID="publish-campus"
            />
          </ScrollView>
        )}
      </View>
    );
  }

  const toCampus = form.direction === 'to_campus';
  // Every fault says why under its field; the drive line hides beside one.
  const departureError = fieldError(
    issues,
    'departure',
    t,
    usualDurationS !== undefined,
    form.day,
    form.leaveAt,
    rules,
  );
  const arrivalError = fieldError(
    issues,
    'latestArrival',
    t,
    usualDurationS !== undefined,
    form.day,
    form.leaveAt,
    rules,
  );
  const days = publishDays(now, PUBLISH_HORIZON_DAYS).map((day, index) => ({
    value: day,
    label:
      index === 0
        ? t('common.day.today')
        : index === 1
          ? t('common.day.tomorrow')
          : formatDate(beirutInstant(day, '12:00')),
  }));
  // With no time yet the picker opens past the minimum lead, inside the window (never at a time refused).
  const lead = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
  const opening = pickerTime(
    form.day,
    {
      want: lead(rules.minLeadMinutes + 5),
      earliest: lead(rules.minLeadMinutes),
      latest: lead(rules.publishHorizonDays * 24 * 60),
    },
    rules.localTimeWindow,
  );
  const at = (time: string | null) => (time === null ? opening : beirutInstant(form.day, time));

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <PublishTopBar step={1} onBack={onBack} />
      <ScrollView
        key="route"
        contentContainerStyle={{ padding: tokens.layout.gutter, gap: theme.space['4'] }}
        keyboardShouldPersistTaps="handled"
      >
        <RouteCard
          forDriver
          direction={form.direction}
          campus={campus?.short_name ?? null}
          place={form.place?.label ?? null}
          onChangeDirection={(direction) => dispatch({ type: 'direction', direction })}
          onPressPlace={noCampus ? openCampuses : onPressPlace}
          onPressCampus={openCampuses}
          testID="publish-route"
        />
        {quoteProblem === undefined || issues.length > 0 ? null : (
          <View style={{ alignItems: 'flex-start', gap: theme.space['1'] }}>
            <AppText
              role="secondary"
              accessibilityLiveRegion="polite"
              style={{ color: theme.colors.error }}
            >
              {quoteProblem.text}
            </AppText>
            {quoteProblem.onRetry === undefined ? null : (
              <AppButton
                variant="text"
                label={t('common.tryAgain')}
                onPress={quoteProblem.onRetry}
                testID="publish-quote-retry"
              />
            )}
          </View>
        )}
        <DateChips
          options={days}
          value={form.day}
          onChange={(day) => dispatch({ type: 'day', day })}
          testID="publish-day"
        />
        {campus === undefined ? null : (
          <>
            <TimeField
              label={
                toCampus
                  ? t('publish.time.leaveAt.label')
                  : t('trip.time.leaveCampusAt.label', { campus: campus.short_name })
              }
              value={form.leaveAt}
              pickerStart={at(form.leaveAt)}
              onChange={(time) => dispatch({ type: 'leaveAt', time })}
              error={departureError}
              testID="publish-leave-at"
            />
            {toCampus ? (
              <TimeField
                label={t('publish.time.latestArrival.label', { campus: campus.short_name })}
                value={form.arriveBy}
                pickerStart={at(form.arriveBy ?? form.leaveAt)}
                onChange={(time) => dispatch({ type: 'arriveBy', time })}
                error={arrivalError}
                testID="publish-arrive-by"
              />
            ) : null}
          </>
        )}
        {usualDurationS === undefined ||
        !toCampus ||
        departureError !== undefined ||
        arrivalError !== undefined ? null : (
          // 8 dp under the field it speaks of, not the page's 16 (M16).
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space['2'],
              marginTop: -theme.space['2'],
            }}
          >
            <AppIcon name="usualDrive" size="sm" color="onSurfaceVariant" />
            <AppText
              role="secondary"
              style={{ flexShrink: 1, color: theme.colors.onSurfaceVariant }}
            >
              {t('publish.time.usualDrive', { minutes: Math.ceil(usualDurationS / 60) })}
            </AppText>
          </View>
        )}
        {campus === undefined ? null : (
          <SwitchRow
            label={t('common.everyWeek')}
            checked={form.repeat}
            onChange={(repeat) => dispatch({ type: 'repeat', repeat })}
            supporting={
              form.repeat ? t('publish.time.repeat.on', { day: weekdayName(form.day) }) : undefined
            }
            testID="publish-repeat"
          />
        )}
      </ScrollView>
      <ActionBar
        primary={{
          label: t('common.next'),
          icon: 'action.next',
          onPress: onNext,
          disabled: !canLeaveRouteStep(form, issues) || noCampus || quotePending,
        }}
        testID="publish-route-action"
      />
    </View>
  );
}
