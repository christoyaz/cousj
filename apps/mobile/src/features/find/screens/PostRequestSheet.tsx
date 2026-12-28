// M24, "Post my request": the short sheet over the results (05 M24; S0-96, S0-99, S0-160; 03 create_passenger_request;
// B32). The title, the trip (the pickup point and the campus, or the campus and the drop-off, with the day and "arrive
// by" or "leave at"), the optional note (200 characters, trimmed when sent), no privacy line and no expiry line, then
// "Post my request". While it is sent the button is busy, so a second tap sends nothing; a failed send shows the
// caller's message above it. It takes typed props and calls no server; the modal sheet around it comes with the screen.
import { tokens } from '@cousj/design-tokens';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, NoteField, StatusStrip } from '../../../ui';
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
  const when = (spoken: boolean) => {
    const values = { day: tripDay(t, at, now, spoken), time: formatTime(at) };
    return direction === 'to_campus'
      ? t('find.post.when.to', values)
      : t('find.post.when.from', values);
  };
  const route =
    direction === 'to_campus'
      ? t('find.post.route.to', { place, campus: campus.shortName })
      : t('find.post.route.from', { place, campus: campus.shortName });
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
      <View>
        <SheetTitle title={t('find.post.title')} />
        <AppText role="body">{route}</AppText>
        <AppText role="secondary" style={grey} accessibilityLabel={when(true)}>
          {when(false)}
        </AppText>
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
