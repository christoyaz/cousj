// M44's route (05 M44, §3.2 `(app)/profile/edit`; B26): what the route file re-exports. A card with its own bar,
// Back and "Edit profile" (07 §5.12), the form (EditProfileScreen: the read-only name and e-mail, Faculty
// (optional)) and Save in the action bar. It reads the member's profile (queries.ts's useMyProfile) and the
// faculties (profile-reads-queries.ts's useFaculties); while the profile loads, S-LOAD's placeholder; a failed
// read is S-ERR with Try again. Save sends update_my_profile with the chosen faculty and campus (the RPC writes both; a null clears one), so it waits for a change; while it runs it is busy;
// a refusal is a snackbar with its line and the page stays; success goes back, M15 already holding the saved
// profile (useSaveMyProfile hands it over, 05 §7.3). A faculty the member holds that the list no longer shows
// (it closed; 02 §6.1.1 lets them keep it) is listed so it stays checked. Offline, the strip shows under the
// bar and Save waits (S-OFF). The Home row is not drawn here (decisions log, B26).
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConnection } from '../../../lib/connection';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { ActionBar, AppIconButton, AppSnackbar, AppText, ErrorState, Skeleton } from '../../../ui';
import { useActiveCampuses } from '../../campuses';
import { OfflineNotice } from '../../connection';
import { useFaculties } from '../profile-reads-queries';
import { useMyProfile, useSaveMyProfile, type MyProfile } from '../queries';
import { EditProfileScreen, type FacultyChoice } from './EditProfileScreen';

/** The reference errors.unknown shows: this screen's id, until a request id exists (05 §4.4). */
const REF = 'M44';

/** The form, once the profile is read: the chosen faculty is the page's to hold until Save. */
function EditForm({ profile, goBack }: { profile: MyProfile; goBack: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const faculties = useFaculties();
  const saving = useSaveMyProfile();
  const current = profile.faculty?.code ?? null;
  // undefined until the member chooses: the profile's own faculty shows until then.
  const [choice, setChoice] = useState<string | null | undefined>(undefined);
  const [hidden, setHidden] = useState(false);
  const selected = choice === undefined ? current : choice;
  const campuses = useActiveCampuses();
  const [campusChoice, setCampusChoice] = useState<string | null>(null);
  const campusId = campusChoice ?? profile.homeCampusId;
  const { offline } = useConnection();

  let faculty: FacultyChoice;
  const query = faculties.query;
  if (query.status === 'ready') {
    const listed = query.faculties.map(({ code, name }) => ({ code, name }));
    const kept =
      profile.faculty === null || listed.some(({ code }) => code === profile.faculty?.code)
        ? []
        : [profile.faculty];
    faculty = {
      status: 'ready',
      options: [...kept, ...listed],
      selected,
      onSelect: setChoice,
    };
  } else if (query.status === 'error') {
    const message = errorText(query.error, REF);
    faculty = {
      status: 'error',
      text: t(message.key, message.params),
      retrying: query.retrying,
      onRetry: () => faculties.retry(),
      onHelp: () => router.push('/help'),
    };
  } else {
    faculty = { status: 'loading' };
  }

  let campus: FacultyChoice;
  const cq = campuses.query;
  if (cq.status === 'ready') {
    campus = {
      status: 'ready',
      options: cq.campuses.map(({ id, name }) => ({ code: id, name })),
      selected: campusId,
      onSelect: setCampusChoice,
    };
  } else if (cq.status === 'error') {
    const message = errorText(cq.error, REF);
    campus = {
      status: 'error',
      text: t(message.key, message.params),
      retrying: cq.retrying,
      onRetry: () => campuses.retry(),
      onHelp: () => router.push('/help'),
    };
  } else {
    campus = { status: 'loading' };
  }

  const changed = selected !== current || campusId !== profile.homeCampusId;

  const onSave = () => {
    setHidden(false);
    void saving.save({ facultyCode: selected, homeCampusId: campusId }).then((saved) => {
      if (saved !== null) goBack();
    });
  };
  const refusal = saving.error === null ? null : errorText(saving.error, REF);
  return (
    <>
      <View style={{ flex: 1 }}>
        <EditProfileScreen
          fullName={`${profile.firstName} ${profile.lastName}`}
          email={profile.email}
          faculty={faculty}
          campus={campus}
        />
        {/* Above the action bar: at the bottom of the form's own area. */}
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', start: 0, end: 0, bottom: 0 }}
        >
          <AppSnackbar
            visible={refusal !== null && !hidden}
            message={refusal === null ? '' : t(refusal.key, refusal.params)}
            onDismiss={() => setHidden(true)}
            testID="profile-edit-refusal"
          />
        </View>
      </View>
      <ActionBar
        primary={{
          label: t('profile.edit.save'),
          onPress: onSave,
          disabled: offline || !changed || query.status !== 'ready' || cq.status !== 'ready',
          loading: saving.busy,
        }}
      />
    </>
  );
}

export function EditProfileRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const profile = useMyProfile();
  const { state } = profile;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  let body;
  if (state.kind === 'ready') {
    body = <EditForm profile={state.profile} goBack={goBack} />;
  } else {
    const message = state.kind === 'error' ? errorText(state.error, REF) : null;
    body = (
      <View
        style={{
          flex: 1,
          paddingHorizontal: theme.space['4'],
          paddingBottom: bottom + theme.space['4'],
        }}
      >
        {state.kind === 'error' && message !== null ? (
          <ErrorState
            text={t(message.key, message.params)}
            onRetry={() => profile.retry()}
            onHelp={() => router.push('/help')}
            retrying={state.retrying}
            testID="profile-edit-error"
          />
        ) : (
          <Skeleton
            screen={t('profile.edit')}
            rows={3}
            layout="profile"
            testID="profile-edit-loading"
          />
        )}
      </View>
    );
  }
  return (
    <View testID="profile-edit" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        style={{
          paddingTop: top,
          paddingHorizontal: theme.space['1'],
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['1'],
        }}
      >
        <AppIconButton
          icon="back"
          accessibilityLabel={t('common.back.a11y')}
          onPress={goBack}
          color="onSurface"
          testID="profile-edit-back"
        />
        {/* Navy on Android, the label colour on the iPhone (07 §5.12, S0-62). */}
        <AppText
          role="screenTitle"
          style={{
            flex: 1,
            color: Platform.OS === 'ios' ? theme.colors.onSurface : theme.colors.primary,
          }}
        >
          {t('profile.edit')}
        </AppText>
      </View>
      <OfflineNotice loaded={state.kind === 'ready'} />
      {body}
    </View>
  );
}
