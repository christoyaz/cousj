// M65 Notification preferences (05 M65; review-log X7-4; B93): five switches, one per type of push, and the line
// that safety and account notices always come through. A type that is off keeps its inbox row. The pure screen:
// the route reads and saves.
import type { NotificationPreferences } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { useEffect } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConnection } from '../../../lib/connection';
import { useAppTheme } from '../../../theme/theme';
import {
  AppIconButton,
  AppText,
  ErrorState,
  Skeleton,
  SwitchRow,
  useSmallBarMinHeight,
} from '../../../ui';
import { OfflineNotice } from '../../connection';
import type { PreferencesQuery } from '../queries';

export interface NotificationPreferencesScreenProps {
  query: PreferencesQuery;
  saving: boolean;
  saveFailed: boolean;
  onChange: (key: keyof NotificationPreferences, on: boolean) => void;
  onRetry: () => void;
  onBack: () => void;
  /** "Get help" on the error state opens M67 (05 §4.1). */
  onHelp: () => void;
}

const ROWS = [
  ['requests', tk('settings.types.requests')],
  ['tripChanges', tk('settings.types.tripChanges')],
  ['reminders', tk('settings.types.reminders')],
  ['messages', tk('settings.types.messages')],
  ['savedRides', tk('settings.types.savedRides')],
] as const satisfies readonly (readonly [keyof NotificationPreferences, string])[];

export function NotificationPreferencesScreen({
  query,
  saving,
  saveFailed,
  onChange,
  onRetry,
  onBack,
  onHelp,
}: NotificationPreferencesScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const barMinHeight = useSmallBarMinHeight();
  const { offline } = useConnection();
  const title = t('settings.types.title');
  const failure = t('settings.types.saveFailed');

  // The line appears under the switches, away from the screen reader's focus, so it is also said.
  useEffect(() => {
    if (saveFailed) AccessibilityInfo.announceForAccessibility(failure);
  }, [saveFailed, failure]);

  return (
    <View testID="settings-types" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        style={{
          paddingTop: top,
          minHeight: barMinHeight,
          paddingHorizontal: theme.space['1'],
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['1'],
        }}
      >
        <AppIconButton
          icon="back"
          accessibilityLabel={t('common.back')}
          onPress={onBack}
          testID="settings-types-back"
        />
        <AppText role="screenTitle" accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </AppText>
      </View>
      <OfflineNotice loaded={query.status === 'ready'} />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.space['4'],
          paddingBottom: theme.space['6'] + bottom,
          paddingTop: theme.space['2'],
          gap: theme.space['2'],
        }}
      >
        {query.status === 'loading' ? (
          <Skeleton screen={title} rows={5} testID="settings-types-loading" />
        ) : query.status === 'error' ? (
          <ErrorState
            text={t('settings.types.loadFailed')}
            onRetry={onRetry}
            onHelp={onHelp}
            testID="settings-types-error"
          />
        ) : (
          <>
            {ROWS.map(([key, label]) => (
              <SwitchRow
                key={key}
                label={t(label)}
                checked={query.switches[key]}
                disabled={saving || offline}
                onChange={(on) => onChange(key, on)}
                testID={`settings-types-${key}`}
              />
            ))}
            {offline ? (
              <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                {t('states.offline.short')}
              </AppText>
            ) : null}
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('settings.types.always')}
            </AppText>
            {saveFailed ? (
              <AppText role="secondary" style={{ color: theme.colors.error }}>
                {failure}
              </AppText>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
