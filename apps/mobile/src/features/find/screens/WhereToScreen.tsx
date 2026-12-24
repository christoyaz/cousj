// M22, "Where to?" (05 M22, S0-68, S0-90; the S6-WhereTo and S3-Forms boards): a full page in two steps. The
// campus step is the CampusPicker (search, Recent, All campuses) and no bar; a tap on a campus moves the
// same page on to the trip step: the passenger's RouteCard (its campus row brings the campus step back),
// the day chips (today and the 7 days after it, 05 M22), the time of the direction ("Arrive at {{campus}}
// by" or "Leave {{campus}} at"), the "Every week" switch (S0-90; no line under it, S0-142b) and Search in
// the bar, off until the campus, the point, the day and the time are set. A campus that is no longer in the
// active rows is not shown: the campus step comes back. Fed by props: the form and its dispatch, the active
// campuses, the recent ones and the clock; the point comes from M17 (B27) and Search hands the form to the
// caller, which calls `search-trips` (the server ranks).
// Not built here, waiting (decisions log, Sat 28 Nov 2026): the top bar "Where to?" with Back (07's
// `AppTopBar`), Saved rides (X7, off) and Search's icon.
import { tokens } from '@cousj/design-tokens';
import { useState, type Dispatch } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import {
  ActionBar,
  CampusPicker,
  DateChips,
  RouteCard,
  SwitchRow,
  TimeField,
  type CampusOption,
} from '../../../ui';
import { beirutInstant, publishDays } from '../../publish';
import { canSearch, type FindForm, type FindFormAction } from '../form';

/** 05 M22: the date is today or one of the 7 days after it. */
export const FIND_HORIZON_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const PICKER_LEAD_MS = 5 * 60 * 1000;

export interface WhereToScreenProps {
  form: FindForm;
  dispatch: Dispatch<FindFormAction>;
  /** The active `campuses` rows. */
  campuses: readonly CampusOption[];
  /** `get_my_recent_campuses()`, the most recent first. */
  recentCampusIds?: readonly string[];
  now: Date;
  /** Opens the pin picker (M17) for the point. */
  onPressPlace: () => void;
  /** Runs the search with the form (→ M23). */
  onSearch: () => void;
  /** The campus list is open over a chosen campus; held by the caller so its Back can close it. */
  choosingCampus?: boolean;
  onChoosingCampus?: (open: boolean) => void;
}

export function WhereToScreen({
  form,
  dispatch,
  campuses,
  recentCampusIds,
  now,
  onPressPlace,
  onSearch,
  choosingCampus: held,
  onChoosingCampus: onHeld,
}: WhereToScreenProps) {
  const [own, setOwn] = useState(false);
  const choosingCampus = held ?? own;
  const onChoosingCampus = onHeld ?? setOwn;
  const theme = useAppTheme();
  const { t } = useTranslation();
  const campus = campuses.find((row) => row.id === form.campusId);

  if (campus === undefined || choosingCampus) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <ScrollView keyboardShouldPersistTaps="handled">
          <CampusPicker
            campuses={campuses}
            recentIds={recentCampusIds}
            selectedId={campus?.id ?? null}
            onSelect={(campusId) => {
              dispatch({ type: 'campus', campusId });
              onChoosingCampus(false);
            }}
            testID="find.campus"
          />
        </ScrollView>
      </View>
    );
  }

  const toCampus = form.direction === 'to_campus';
  const days = publishDays(now, FIND_HORIZON_DAYS).map((day, index) => ({
    value: day,
    label:
      index === 0
        ? t('common.day.today')
        : index === 1
          ? t('common.day.tomorrow')
          : formatDate(beirutInstant(day, '12:00')),
  }));

  // search_trips takes a time from now to the horizon, 7 × 24 h ahead (03 §4.4), and refuses any other: said here,
  // so the last day's later times and today's past ones are never sent.
  const needed = form.time === null ? null : beirutInstant(form.day, form.time);
  const latest = new Date(now.getTime() + FIND_HORIZON_DAYS * DAY_MS);
  const timeError =
    needed === null
      ? undefined
      : needed < now
        ? t('find.trip.time.past')
        : needed > latest
          ? t('find.trip.time.latest', { time: formatTime(latest) })
          : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{ padding: tokens.layout.gutter, gap: theme.space['4'] }}
        keyboardShouldPersistTaps="handled"
      >
        <RouteCard
          direction={form.direction}
          campus={campus.short_name}
          place={form.place?.label ?? null}
          onChangeDirection={(direction) => dispatch({ type: 'direction', direction })}
          onPressPlace={onPressPlace}
          onPressCampus={() => onChoosingCampus(true)}
          testID="find.route"
        />
        <DateChips
          options={days}
          value={form.day}
          onChange={(day) => dispatch({ type: 'day', day })}
          testID="find.day"
        />
        <TimeField
          label={
            toCampus
              ? t('find.trip.arriveBy.label', { campus: campus.short_name })
              : t('trip.time.leaveCampusAt.label', { campus: campus.short_name })
          }
          value={form.time}
          // With no time yet the picker starts a little ahead: the current minute is already past for today.
          pickerStart={
            form.time === null
              ? new Date(now.getTime() + PICKER_LEAD_MS)
              : beirutInstant(form.day, form.time)
          }
          onChange={(time) => dispatch({ type: 'time', time })}
          error={timeError}
          testID="find.time"
        />
        <SwitchRow
          label={t('common.everyWeek')}
          checked={form.weekly}
          onChange={(weekly) => dispatch({ type: 'weekly', weekly })}
          testID="find.weekly"
        />
      </ScrollView>
      <ActionBar
        primary={{
          label: t('find.trip.search'),
          onPress: onSearch,
          disabled: !canSearch(form) || timeError !== undefined,
        }}
        testID="find.action"
      />
    </View>
  );
}
