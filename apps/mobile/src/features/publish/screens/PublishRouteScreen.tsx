// M16, the publish route and time (05 M16; M18's time and rules on it since S0-100; S0-101; the S7-Route and
// S7-Time boards): the top bar ("1 of 3"), the driver's RouteCard, the day chips with no caption, the time
// fields of the direction ("Leave at" and "At {{campus}} by", or "Leave {{campus}} at"), the usual drive
// once the route has one, and Next, off until the step is complete and no field is in error. draft.ts's
// faults show under their field in 05's copy (S0-101). The campus row opens the CampusPicker on this page;
// with no campus yet the card shows that row empty and the time fields, whose labels name the campus, wait
// for it. The usual drive sits under the promise: to a campus only, and not while a time is in error (the
// S7-Time error frames). Fed by props: the form and its dispatch, the active campuses,
// the clock (`now`) and the settings; the point comes from M17 (B27) and the drive time from `trip-quote`.
// The "Every week" switch sits under the times once the campus is chosen (S0-101): on, its line names the day's
// weekday and says holidays are skipped. Not built here: the drive line's car-clock glyph and Next's arrow (no icon
// token), and copy for the window and span faults (none in en.draft.json), nor for an arrival before the
// departure while the route has no usual drive yet (the promise sentence needs its minutes): Next stays off
// for them, with no message.
import { tokens } from '@cousj/design-tokens';
import type { TFunction } from 'i18next';
import { useState, type Dispatch } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import {
  ActionBar,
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
import type { DraftTimeField, DraftTimeIssue, PublishRules } from '../draft';
import {
  canLeaveRouteStep,
  routeStepIssues,
  type PublishForm,
  type PublishFormAction,
} from '../form';
import { beirutInstant, publishDays, weekdayName } from '../when';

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
  /** The campus page opened or closed: the route holds its snackbar back while it is open. */
  onCampusPage?: (open: boolean) => void;
  now: Date;
  rules: PublishRules;
  /** The quote's `duration_s`, once `trip-quote` has answered. */
  usualDurationS?: number;
  onPressPlace: () => void;
  onBack: () => void;
  onNext: () => void;
}

/** A field's first fault in 05's copy; a fault with no copy yet shows nothing. */
function fieldError(
  issues: readonly DraftTimeIssue[],
  field: DraftTimeField,
  t: TFunction,
  driveKnown: boolean,
): string | undefined {
  for (const issue of issues) {
    if (issue.field !== field) continue;
    if (issue.code === 'horizon_exceeded') {
      return t('errors.horizon_exceeded.min_lead', {
        minutes: issue.minutes,
        earliest: formatTime(issue.earliest),
      });
    }
    // Before the route has a usual drive, the minutes would read 0: no sentence, Next stays off.
    if (issue.code === 'promise_impossible' && driveKnown) {
      return t('errors.promise_impossible.drive', {
        minutes: issue.minutes,
        earliest: formatTime(issue.earliest),
      });
    }
  }
  return undefined;
}

export function PublishRouteScreen({
  form,
  dispatch,
  campuses,
  recentCampusIds,
  campusError,
  onCampusPage,
  now,
  rules,
  usualDurationS,
  onPressPlace,
  onBack,
  onNext,
}: PublishRouteScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [choosingCampus, setChoosingCampus] = useState(false);
  const choose = (open: boolean) => {
    setChoosingCampus(open);
    onCampusPage?.(open);
  };
  const campus = campuses.find((row) => row.id === form.campusId);

  if (choosingCampus) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <PublishTopBar step={1} onBack={() => choose(false)} />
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
          <ScrollView keyboardShouldPersistTaps="handled" testID="publish-campus-scroll">
            <CampusPicker
              campuses={campuses}
              recentIds={recentCampusIds}
              selectedId={form.campusId}
              onSelect={(campusId) => {
                dispatch({ type: 'campus', campusId });
                choose(false);
              }}
              testID="publish-campus"
            />
          </ScrollView>
        )}
      </View>
    );
  }

  const issues = routeStepIssues(form, now, rules, usualDurationS);
  const toCampus = form.direction === 'to_campus';
  // A field shows a fault only when it has copy; the drive line hides only beside a visible one.
  const departureError = fieldError(issues, 'departure', t, usualDurationS !== undefined);
  const arrivalError = fieldError(issues, 'latestArrival', t, usualDurationS !== undefined);
  const days = publishDays(now, PUBLISH_HORIZON_DAYS).map((day, index) => ({
    value: day,
    label:
      index === 0
        ? t('common.day.today')
        : index === 1
          ? t('common.day.tomorrow')
          : formatDate(beirutInstant(day, '12:00')),
  }));
  const at = (time: string | null) => (time === null ? now : beirutInstant(form.day, time));

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <PublishTopBar step={1} onBack={onBack} />
      <ScrollView
        contentContainerStyle={{ padding: tokens.layout.gutter, gap: theme.space['4'] }}
        keyboardShouldPersistTaps="handled"
      >
        <RouteCard
          forDriver
          direction={form.direction}
          campus={campus?.short_name ?? null}
          place={form.place?.label ?? null}
          onChangeDirection={(direction) => dispatch({ type: 'direction', direction })}
          onPressPlace={onPressPlace}
          onPressCampus={() => choose(true)}
          testID="publish-route"
        />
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
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('publish.time.usualDrive', { minutes: Math.ceil(usualDurationS / 60) })}
          </AppText>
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
          onPress: onNext,
          disabled: !canLeaveRouteStep(form, issues),
        }}
        testID="publish-route-action"
      />
    </View>
  );
}
