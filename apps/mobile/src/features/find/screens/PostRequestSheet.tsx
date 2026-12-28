// M24, "Post my request": the short sheet over the results (05 M24; S0-96, S0-99, S0-160; 03 create_passenger_request;
// B32). The title, the trip (the pickup point and the campus, or the campus and the drop-off, with the day and "arrive
// by" or "leave at"), the optional note (200 characters, trimmed when sent), no privacy line and no expiry line, then
// "Post my request". While it is sent the button is busy, so a second tap sends nothing; a failed send shows the
// caller's message above it. It takes typed props and calls no server; the modal sheet around it comes with the screen.
import { tokens } from '@cousj/design-tokens';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText, NoteField, StatusStrip } from '../../../ui';
import { hiddenFromAccessibility } from '../../../ui/state';
import { tripDay } from '../../trip';
import { SheetTitle } from '../../../ui/SheetTitle';
import { useConnection } from '../../../lib/connection';
import { OfflineReason } from '../../connection';

export interface PostRequestSheetProps {
  /** The searched point's label. */
  place: string;
  campus: { shortName: string };
  direction: 'to_campus' | 'from_campus';
  /** The asked time: when to arrive (to a campus) or to leave (from it). */
  at: Date;
  /** The caller's clock, for "Today" and "Tomorrow". */
  now: Date;
  /** Posts the request; the note comes trimmed, empty when none was written. */
  onSubmit: (request: { note: string }) => void;
  /** As a sheet: its visible Close (a11y P9, G8: no drag-only way out). */
  onClose?: () => void;
  submitting?: boolean;
  /** The message of a failed post, already translated. */
  error?: string;
}

export function PostRequestSheet({
  place,
  campus,
  direction,
  at,
  now,
  onSubmit,
  submitting = false,
  onClose,
  error,
}: PostRequestSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const [note, setNote] = useState('');
  const grey = { color: theme.colors.onSurfaceVariant };
  const line = { flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] } as const;
  const mark = {
    width: theme.size.iconMd,
    height: theme.size.iconMd,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  const when = (spoken: boolean) => {
    const values = { day: tripDay(t, at, now, spoken), time: formatTime(at) };
    if (direction === 'to_campus')
      return spoken ? t('find.post.when.to.a11y', values) : t('find.post.when.to', values);
    return spoken ? t('find.post.when.from.a11y', values) : t('find.post.when.from', values);
  };
  // The two ends, as the M24 board draws them: the searched point's teal dot and the campus's navy square.
  const pointMark = (
    <View
      style={[mark, { borderRadius: theme.radius.full, backgroundColor: theme.colors.tealWash }]}
    >
      <View
        style={{
          width: theme.space['3'],
          height: theme.space['3'],
          borderRadius: theme.radius.full,
          backgroundColor: theme.colors.success,
        }}
      />
    </View>
  );
  const campusMark = (
    <View style={[mark, { borderRadius: theme.radius.sm, backgroundColor: theme.colors.primary }]}>
      <AppIcon name="campus" size="sm" color="onPrimary" />
    </View>
  );
  const end = (icon: ReactNode, label: string, value: string) => (
    <View style={line}>
      <View {...hiddenFromAccessibility}>{icon}</View>
      <View style={{ flex: 1 }}>
        <AppText role="caption" style={grey}>
          {label}
        </AppText>
        <AppText role="body" style={{ color: theme.colors.onSurface }}>
          {value}
        </AppText>
      </View>
    </View>
  );
  return (
    <View
      testID="find.post"
      style={{
        backgroundColor: theme.colors.surface,
        paddingHorizontal: tokens.layout.gutter,
        // No top padding: the sheet's 48 dp handle row is the gap (issue 1418, system-9).
        paddingBottom: theme.space['4'],
        gap: theme.space['4'],
      }}
    >
      <SheetTitle title={t('find.post.title')} />
      <View
        testID="find.post.summary"
        style={{
          borderWidth: 1,
          borderColor: theme.colors.outlineVariant,
          borderRadius: theme.radius.md,
          padding: tokens.layout.cardPadding,
          gap: theme.space['3'],
        }}
      >
        {direction === 'to_campus' ? (
          <>
            {end(pointMark, t('route.from.pickup'), place)}
            {end(campusMark, t('route.to.campus'), campus.shortName)}
          </>
        ) : (
          <>
            {end(campusMark, t('route.from.campus'), campus.shortName)}
            {end(pointMark, t('route.to.dropoff'), place)}
          </>
        )}
        <View style={line}>
          <View style={[mark, { backgroundColor: theme.colors.surface }]}>
            <AppIcon name="calendar.time" size="sm" color="onSurfaceVariant" />
          </View>
          <AppText role="secondary" style={[grey, { flex: 1 }]} accessibilityLabel={when(true)}>
            {when(false)}
          </AppText>
        </View>
      </View>
      <NoteField
        label={t('find.post.note.label')}
        value={note}
        onChangeText={setNote}
        testID="find.post.note"
      />
      {error === undefined ? null : <StatusStrip kind="error" text={error} />}
      <AppButton
        size="lg"
        label={t('find.post.submit')}
        loading={submitting}
        disabled={offline}
        onPress={() => {
          onSubmit({ note: note.trim() });
        }}
        icon="post"
        testID="find.post.submit"
      />
      <OfflineReason />
      {onClose === undefined ? null : (
        <AppButton
          variant="tertiary"
          size="lg"
          label={t('common.close')}
          onPress={onClose}
          disabled={submitting}
          testID="find.post.close"
        />
      )}
    </View>
  );
}
