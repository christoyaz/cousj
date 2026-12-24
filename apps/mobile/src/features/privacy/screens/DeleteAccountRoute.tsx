// M61's route (05 §3.2 `(account)/privacy/delete`; B43): reads the member's e-mail (the profile) and what still runs
// (queries.ts), keeps what was typed, and on Delete my account runs the flow of delete-account.ts: the request, a
// sign-in again when the server asks for it, the wipe of this phone. A scheduled deletion moves to the goodbye
// page with its due date; a refusal says why in a snackbar (a passenger who just joined: plain words, press
// again); backing out of the sign-in says nothing. A suspended or banned member reaches the page too (05 §3.1).
import type { ReadError } from '@cousj/api-client';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar } from '../../../ui';
import { useMyProfile } from '../../profile';
import { deleteAccount } from '../delete-account';
import { deleteAccountDeps } from '../delete-account-ports';
import { useDeletionBlockers } from '../queries';
import { DeleteAccountScreen, type DeleteAccountState } from './DeleteAccountScreen';
import { usePrivacyBack } from './PrivacyCentreRoute';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M61';

/** One deletion at a time on this phone, though the member leaves the page and opens it again while it runs. */
let running = false;

export function DeleteAccountRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const theme = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const onBack = usePrivacyBack();
  const profile = useMyProfile();
  const blockers = useDeletionBlockers();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const say = (error: ReadError) => {
    const { key, params } = errorText(error, REF);
    setNotice(t(key, params));
  };

  let state: DeleteAccountState;
  // What still runs is information: a deletion can always be started (S0-143), so a list that cannot be read
  // leaves the page usable, with an empty list. Only the e-mail to type again is needed.
  if (profile.state.kind === 'ready' && blockers.query.status !== 'loading') {
    state = {
      status: 'ready',
      email: profile.state.profile.email,
      blockers: blockers.query.status === 'ready' ? blockers.query.blockers : [],
    };
  } else if (profile.state.kind === 'error') {
    const { key, params } = errorText(profile.state.error, REF);
    state = { status: 'error', text: t(key, params) };
  } else {
    state = { status: 'loading' };
  }

  const onDelete = () => {
    if (running) return;
    running = true;
    setBusy(true);
    setNotice(null);
    void deleteAccount(deleteAccountDeps()).then((outcome) => {
      running = false;
      setBusy(false);
      if (outcome.kind === 'done') {
        router.replace({ pathname: '/auth/goodbye', params: { due: outcome.dueAt } });
      } else if (outcome.kind === 'refused') {
        if (
          outcome.error.code === 'invalid_state' &&
          outcome.error.params['reason'] === 'seat_appeared'
        ) {
          setNotice(t('privacy.delete.seatAppeared'));
        } else say(outcome.error);
      } else if (outcome.kind === 'stepUpFailed') {
        setNotice(t('privacy.delete.stepUpFailed'));
      } else if (outcome.kind === 'differentAccount') {
        setNotice(t('privacy.delete.differentAccount'));
      }
    });
  };

  const retry = () => {
    profile.retry();
  };

  return (
    <View style={{ flex: 1 }}>
      <DeleteAccountScreen
        state={state}
        typed={typed}
        busy={busy}
        onType={setTyped}
        onDelete={onDelete}
        onBack={onBack}
        onRetry={retry}
        onHelp={() => router.push('/help')}
      />
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: theme.space['0'],
          start: theme.space['0'],
          end: theme.space['0'],
          bottom,
        }}
      >
        <AppSnackbar
          visible={notice !== null}
          message={notice ?? ''}
          onDismiss={() => setNotice(null)}
          testID="privacy-delete-notice"
        />
      </View>
    </View>
  );
}
