// "What CoUSJ keeps about you" (05 M58's list, which its first row opens: S0-126 K2; the S11-Privacy board):
// each kind of data with how long it is kept, plain text with nothing to press, each kind read with its time
// as one item. The times follow 08 §20.7's retention jobs and 05 M58 as amended: the profile while the
// account exists; trips and bookings kept without the member's name after 12 months (the pseudonymisation
// job), unless a report or disagreement is linked to the trip (some other records can still name the member); chats read-only after the trip (7 days,
// S0-126) and deleted later unless a report or disagreement holds them; live positions never stored, only a trip's start, end and arrival. The times come from get_privacy_summary(),
// so nothing is claimed until the server has sent them. The money line comes with the wallet (X6, off).
import type { PrivacySummary } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppText, ErrorState, Skeleton } from '../../../ui';
import { PrivacyBar } from '../components/PrivacyBar';

export type WhatWeKeepState =
  | { status: 'loading' }
  | { status: 'error'; /** The mapped message, already translated. */ text: string }
  | { status: 'ready'; summary: PrivacySummary };

export interface WhatWeKeepScreenProps {
  state: WhatWeKeepState;
  onBack: () => void;
  onRetry: () => void;
  /** "Get help" on the error state opens M67 (05 §4.1). */
  onHelp: () => void;
}

export function WhatWeKeepScreen({ state, onBack, onRetry, onHelp }: WhatWeKeepScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const title = t('privacy.row.whatWeKeep');

  /** Each kind of data and how long it is kept. */
  const kept = (summary: PrivacySummary) => {
    const hours = summary.chatsReadOnlyHours;
    const readOnly =
      hours % 24 === 0
        ? t('privacy.period.days', { count: hours / 24 })
        : t('privacy.period.hours', { count: hours });
    const deleted = t('privacy.period.days', { count: summary.chatsDeleteDays });
    return [
      [t('privacy.keeps.profile'), t('privacy.keeps.profile.time')],
      [t('privacy.keeps.trips'), t('privacy.keeps.trips.time', { count: summary.tripsMonths })],
      [t('privacy.keeps.chats'), t('privacy.keeps.chats.time', { readOnly, deleted })],
      [t('privacy.keeps.live'), t('privacy.keeps.live.time')],
    ] as const;
  };

  return (
    <View testID="privacy-kept" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <PrivacyBar title={title} onBack={onBack} testID="privacy-kept-bar" />
      <ScrollView
        contentContainerStyle={{
          paddingTop: theme.space['2'],
          paddingBottom: bottom + theme.space['6'],
        }}
      >
        {state.status === 'loading' ? (
          <Skeleton screen={title} rows={4} testID="privacy-kept-loading" />
        ) : null}
        {state.status === 'error' ? (
          <ErrorState
            text={state.text}
            onRetry={onRetry}
            onHelp={onHelp}
            testID="privacy-kept-error"
          />
        ) : null}
        {state.status === 'ready' &&
          kept(state.summary).map(([kind, time]) => (
            <View
              key={kind}
              accessible
              accessibilityLabel={[kind, time].join(', ')}
              style={{
                minHeight: tokens.layout.listRowTwoLine,
                justifyContent: 'center',
                paddingHorizontal: tokens.layout.gutter,
                paddingVertical: theme.space['2'],
              }}
            >
              <AppText role="body" style={{ color: theme.colors.onSurface }}>
                {kind}
              </AppText>
              <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                {time}
              </AppText>
            </View>
          ))}
      </ScrollView>
    </View>
  );
}
