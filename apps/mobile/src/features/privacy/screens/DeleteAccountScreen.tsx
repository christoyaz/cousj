// M61, Delete my account (05 M61; B43): a pure screen. It says what happens right away and what happens between day 7
// and day 10 before the member confirms; what still runs (a trip in progress, an open dispute) is listed and does not
// block the button (S0-143: a deletion can always be started); the button stays off until the typed USJ e-mail
// matches the account's, whatever its case (S0-126). What each action does is the caller's. S-LOAD and S-ERR as
// 05 §4.1.
import type { DeletionBlocker } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import type { ReactElement } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, AppTextField, ErrorState, Skeleton } from '../../../ui';
import { useTopOffset } from '../../../ui/RibbonFrame';
import { PrivacyBar } from '../components/PrivacyBar';

export type DeleteAccountState =
  | { status: 'loading' }
  | { status: 'error'; /** The mapped message, already translated. */ text: string }
  | {
      status: 'ready';
      /** The account's USJ e-mail, to be typed again. */ email: string;
      blockers: DeletionBlocker[];
    };

export interface DeleteAccountScreenProps {
  state: DeleteAccountState;
  /** What the member typed in the confirmation field. */
  typed: string;
  /** The request is running (a sign-in may be open). */
  busy: boolean;
  onType: (text: string) => void;
  onDelete: () => void;
  onBack: () => void;
  onRetry: () => void;
  /** "Get help" on the error state opens M67 (05 §4.1; B26). */
  onHelp: () => void;
}

const NOW = [
  tk('privacy.delete.now.signedOut'),
  tk('privacy.delete.now.trips'),
  tk('privacy.delete.now.seats'),
  tk('privacy.delete.now.requests'),
  tk('privacy.delete.now.running'),
] as const;

const LATER = [
  tk('privacy.delete.later.removed'),
  tk('privacy.delete.later.kept'),
  tk('privacy.delete.later.code'),
  tk('privacy.delete.later.waits'),
  tk('privacy.delete.later.noMail'),
] as const;

export function DeleteAccountScreen({
  state,
  typed,
  busy,
  onType,
  onDelete,
  onBack,
  onRetry,
  onHelp,
}: DeleteAccountScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  // What the ribbon takes above the screen, which the keyboard's padding would otherwise miss (05 §4.7).
  const topOffset = useTopOffset();
  const title = t('privacy.delete.title');

  const list = (heading: string, keys: readonly string[]) => (
    <View style={{ gap: theme.space['2'] }}>
      <AppText
        role="sectionTitle"
        accessibilityRole="header"
        style={{ color: theme.colors.onSurface }}
      >
        {heading}
      </AppText>
      {keys.map((key) => (
        <AppText key={key} role="body" style={{ color: theme.colors.onSurface }}>
          {t(key)}
        </AppText>
      ))}
    </View>
  );

  let body: ReactElement;
  if (state.status === 'ready') {
    const account = state.email.trim().toLowerCase();
    const matches = account !== '' && typed.trim().toLowerCase() === account;
    body = (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: theme.space['4'],
          paddingTop: theme.space['2'],
          paddingBottom: bottom + theme.space['6'],
          gap: theme.space['5'],
        }}
      >
        <AppText role="body" style={{ color: theme.colors.onSurface }}>
          {t('privacy.delete.intro')}
        </AppText>
        {list(t('privacy.delete.nowTitle'), NOW)}
        {state.blockers.length === 0 ? null : (
          <View style={{ gap: theme.space['2'] }}>
            <AppText
              role="sectionTitle"
              accessibilityRole="header"
              style={{ color: theme.colors.onSurface }}
            >
              {t('privacy.delete.stillTitle')}
            </AppText>
            {state.blockers.map((blocker) => (
              <AppText
                key={`${blocker.kind}:${blocker.id}`}
                role="body"
                style={{ color: theme.colors.onSurface }}
              >
                {t(
                  blocker.kind === 'trip_in_progress'
                    ? tk('privacy.delete.still.trip')
                    : tk('privacy.delete.still.dispute'),
                )}
              </AppText>
            ))}
          </View>
        )}
        {list(t('privacy.delete.laterTitle'), LATER)}
        <AppText role="sectionTitle" style={{ color: theme.colors.onSurface }}>
          {t('privacy.delete.undone')}
        </AppText>
        <AppTextField
          label={t('privacy.delete.confirmLabel')}
          helper={t('privacy.delete.confirmHelper')}
          value={typed}
          onChangeText={onType}
          testID="privacy-delete-email"
        />
        <AppButton
          label={t('privacy.delete.action')}
          variant="destructive"
          loading={busy}
          disabled={!matches || busy}
          onPress={onDelete}
          testID="privacy-delete-action"
        />
      </ScrollView>
    );
  } else {
    body = (
      <View
        style={{
          flex: 1,
          paddingHorizontal: theme.space['4'],
          paddingTop: theme.space['2'],
          paddingBottom: bottom + theme.space['4'],
        }}
      >
        {state.status === 'loading' ? (
          <Skeleton screen={title} rows={4} testID="privacy-delete-loading" />
        ) : (
          <ErrorState
            text={state.text}
            onRetry={onRetry}
            onHelp={onHelp}
            testID="privacy-delete-error"
          />
        )}
      </View>
    );
  }

  return (
    // The typed e-mail sits low on a long page: the keyboard must not cover it (found in review).
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={topOffset}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      testID="privacy-delete"
    >
      <PrivacyBar title={title} onBack={onBack} testID="privacy-delete-bar" />
      {body}
    </KeyboardAvoidingView>
  );
}
