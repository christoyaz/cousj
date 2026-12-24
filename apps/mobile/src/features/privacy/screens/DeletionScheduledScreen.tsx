// The page for a member whose deletion is scheduled (03 §3.18; B43): the boot gate shows it instead of the app. It
// says the account is being deleted and the day it is gone at the latest (the server's date, in Beirut time), what
// is kept when a suspension or a report is still open on that day (the privacy notice's wording), a way to finish
// a trip still being driven, and Sign out. Nothing else is reachable from here.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText } from '../../../ui';

export interface DeletionScheduledScreenProps {
  /** The completion day the server gave (an ISO instant). */
  dueAt: string;
  /** A trip the member is still driving (get_deletion_blockers: trip_in_progress), or null. */
  tripId: string | null;
  busy: boolean;
  onOpenTrip: () => void;
  onSignOut: () => void;
}

export function DeletionScheduledScreen({
  dueAt,
  tripId,
  busy,
  onOpenTrip,
  onSignOut,
}: DeletionScheduledScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const at = new Date(dueAt);
  const date = Number.isNaN(at.getTime()) ? dueAt : formatDate(at);
  const color = { color: theme.colors.onSurface };

  return (
    <View
      testID="privacy-scheduled"
      style={{
        flex: 1,
        justifyContent: 'center',
        gap: theme.space['4'],
        paddingHorizontal: theme.space['4'],
        paddingTop: top + theme.space['4'],
        paddingBottom: bottom + theme.space['4'],
        backgroundColor: theme.colors.surface,
      }}
    >
      <AppText role="screenTitle" accessibilityRole="header" style={color}>
        {t('privacy.scheduled.title')}
      </AppText>
      <AppText role="body" style={color}>
        {t('privacy.scheduled.body', { date })}
      </AppText>
      <AppText role="body" style={color}>
        {t('privacy.scheduled.kept')}
      </AppText>
      {tripId === null ? null : (
        <View style={{ gap: theme.space['2'] }}>
          <AppText role="body" style={color}>
            {t('privacy.scheduled.trip')}
          </AppText>
          <AppButton
            label={t('privacy.scheduled.openTrip')}
            onPress={onOpenTrip}
            testID="privacy-scheduled-trip"
          />
        </View>
      )}
      <AppButton
        label={t('privacy.scheduled.signOut')}
        onPress={onSignOut}
        disabled={busy}
        testID="privacy-scheduled-signout"
      />
    </View>
  );
}
