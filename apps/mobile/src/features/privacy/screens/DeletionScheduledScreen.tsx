// The page for a member whose deletion is scheduled (03 §3.18; B43): the boot gate shows it instead of the app. It
// says the account is being deleted and the day it is due (the server's date, in Beirut time), what
// is kept while a report, a suspension or a ban stands (the approved wording), a way to finish a trip that is
// running, and Sign out. It scrolls (07 UI-8: 200 % text). Nothing else is reachable from here.
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText } from '../../../ui';

export interface DeletionScheduledScreenProps {
  /** The completion day the server gave (an ISO instant). */
  dueAt: string;
  /** A trip of the member that is running (get_deletion_blockers: trip_in_progress), or null. */
  tripId: string | null;
  /** The list of running trips could not be read: the page says so and offers Try again. */
  tripCheckFailed: boolean;
  onRetry: () => void;
  busy: boolean;
  onOpenTrip: () => void;
  onSignOut: () => void;
}

export function DeletionScheduledScreen({
  dueAt,
  tripId,
  tripCheckFailed,
  onRetry,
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
    <ScrollView
      testID="privacy-scheduled"
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: 'center',
        gap: theme.space['4'],
        paddingHorizontal: theme.space['4'],
        paddingTop: top + theme.space['4'],
        paddingBottom: bottom + theme.space['4'],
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
      {tripCheckFailed ? (
        <View style={{ gap: theme.space['2'] }}>
          <AppText role="body" style={color}>
            {t('privacy.scheduled.tripUnknown')}
          </AppText>
          <AppButton
            label={t('common.tryAgain')}
            onPress={onRetry}
            testID="privacy-scheduled-retry"
          />
        </View>
      ) : null}
      <AppButton
        label={t('privacy.scheduled.signOut')}
        onPress={onSignOut}
        disabled={busy}
        testID="privacy-scheduled-signout"
      />
    </ScrollView>
  );
}
