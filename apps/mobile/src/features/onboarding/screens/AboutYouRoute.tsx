// M06b "About you" wired to the server (05 M06b, S0-141, S0-124b; B24): what the `(onboarding)/about-you` route
// shows. It reads the member's profile (profile/queries.ts's useMyProfile), the faculties and the active
// campuses, and shows what the profile already holds as chosen (the USJ sign-in may have given one or both). A
// member whose profile holds both skips the page at once (S0-124b). Continue saves both with update_my_profile
// (useSaveMyProfile: the RPC writes both columns) and goes to the index; a refusal is a snackbar with its
// sentence and the page stays. A refusal as account_inactive (the account changed: suspended, or a newer text to
// accept) runs the boot again first, busy until its answer, as M08 does (DriverRoute): the gate moves a restricted
// member itself, and one who has "Before you start" to finish is sent there from here, since the gate lets them
// stay on this page. A list that cannot be read is S-ERR in its own group, a profile that cannot be
// read S-ERR for the page; both have Try again. With no faculty to choose from the page cannot be finished, so it
// goes on to the index with nothing saved, by the rule Home asks with (home/about-you-required.ts). The server accepts the write only from a member who finished
// "Before you start" (an active member), so this page comes after it and never before.
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar, ErrorState, Skeleton } from '../../../ui';
import { useBoot } from '../../boot';
import { useActiveCampuses } from '../../campuses';
import { OfflineNotice } from '../../connection';
import { useFaculties, useMyProfile, useSaveMyProfile, type MyProfile } from '../../profile';
import { AboutYouScreen, type ChoiceGroup } from './AboutYouScreen';

/** The reference errors.unknown shows: this page's id, until a request id exists (05 §4.4). */
const REF = 'M06b';

/** The form, once the profile is read: the member's choices are the page's to hold until Continue. */
function AboutYouForm({ profile }: { profile: MyProfile }) {
  const { t } = useTranslation();
  const router = useRouter();
  const faculties = useFaculties();
  const campuses = useActiveCampuses();
  const saving = useSaveMyProfile();
  const { retry: rerunBoot } = useBoot();
  // The last account_inactive refusal the boot has been run for: until then Continue stays busy.
  const [checked, setChecked] = useState<typeof saving.error>(null);
  const asked = useRef<typeof saving.error>(null);
  const inactive = saving.error?.code === 'account_inactive';
  const checking = inactive && checked !== saving.error;
  useEffect(() => {
    const error = saving.error;
    if (error?.code !== 'account_inactive' || asked.current === error) return;
    asked.current = error;
    void rerunBoot().then((next) => {
      if (next?.kind === 'needsOnboarding') router.replace('/charter');
      setChecked(error);
    });
  }, [saving.error, rerunBoot, router]);
  // undefined until the member chooses: what the profile holds shows until then.
  const [faculty, setFaculty] = useState<string | undefined>(undefined);
  const [campus, setCampus] = useState<string | undefined>(undefined);
  const [hidden, setHidden] = useState(false);
  const facultyCode = faculty ?? profile.faculty?.code ?? null;

  const group = (
    read:
      | { status: 'loading' }
      | { status: 'error'; error: Parameters<typeof errorText>[0]; retrying: boolean }
      | { status: 'ready'; options: readonly { id: string; name: string }[] },
    retry: () => void,
    selected: string | null,
    onSelect: (id: string) => void,
  ): ChoiceGroup => {
    if (read.status === 'ready')
      return { status: 'ready', options: read.options, selected, onSelect };
    if (read.status === 'error') {
      const message = errorText(read.error, REF);
      return {
        status: 'error',
        text: t(message.key, message.params),
        retrying: read.retrying,
        onRetry: retry,
        onHelp: () => router.push('/help'),
      };
    }
    return { status: 'loading' };
  };

  const fq = faculties.query;
  const cq = campuses.query;
  // A home campus that has closed is not in the list, so none is chosen: the member picks an open one (S0-141).
  const wantedCampus = campus ?? profile.homeCampusId;
  const campusId =
    cq.status === 'ready' && !cq.campuses.some(({ id }) => id === wantedCampus)
      ? null
      : wantedCampus;
  // A faculty the member holds that the list no longer shows (it closed; 02 §6.1.1 lets them keep it) is
  // listed so it stays checked.
  const keptFaculty =
    profile.faculty !== null &&
    fq.status === 'ready' &&
    !fq.faculties.some(({ code }) => code === profile.faculty?.code)
      ? [{ id: profile.faculty.code, name: profile.faculty.name }]
      : [];
  const noFaculty = fq.status === 'ready' && fq.faculties.length === 0 && profile.faculty === null;
  useEffect(() => {
    if (noFaculty) router.replace('/');
  }, [noFaculty, router]);
  const facultyGroup = group(
    fq.status === 'ready'
      ? {
          status: 'ready',
          options: [...keptFaculty, ...fq.faculties.map(({ code, name }) => ({ id: code, name }))],
        }
      : fq,
    faculties.retry,
    facultyCode,
    setFaculty,
  );
  const campusGroup = group(
    cq.status === 'ready'
      ? { status: 'ready', options: cq.campuses.map(({ id, name }) => ({ id, name })) }
      : cq,
    campuses.retry,
    campusId,
    setCampus,
  );

  const onContinue = () => {
    if (facultyCode === null || campusId === null) return;
    setHidden(false);
    void saving.save({ facultyCode, homeCampusId: campusId }).then((saved) => {
      if (saved !== null) router.replace('/');
    });
  };
  const refusal = saving.error === null ? null : errorText(saving.error, REF);
  return (
    <AboutYouScreen
      faculty={facultyGroup}
      campus={campusGroup}
      onContinue={onContinue}
      saving={saving.busy || checking}
      notice={
        <AppSnackbar
          visible={refusal !== null && !hidden && !checking}
          message={refusal === null ? '' : t(refusal.key, refusal.params)}
          onDismiss={() => setHidden(true)}
          testID="about-you-refusal"
        />
      }
    />
  );
}

export function AboutYouRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const profile = useMyProfile();
  const { state } = profile;
  // Only the first read decides the skip: a profile saved here goes to the index by Continue itself.
  const [skip, setSkip] = useState<boolean | null>(null);
  if (state.kind === 'ready' && skip === null) {
    setSkip(state.profile.faculty !== null && state.profile.homeCampusId !== null);
  }
  useEffect(() => {
    if (skip === true) router.replace('/');
  }, [skip, router]);

  const frame = {
    flex: 1,
    backgroundColor: theme.colors.surface,
    paddingTop: top + theme.space['6'],
  } as const;
  // Nothing of the form is drawn until the first read has decided the skip, and none for a skip. The screen
  // draws its own inset and surface; the two placeholders below draw theirs.
  if (state.kind === 'ready' && skip === false) {
    return <AboutYouForm profile={state.profile} />;
  }
  if (state.kind === 'error') {
    const message = errorText(state.error, REF);
    return (
      <View
        testID="about-you-error"
        style={{
          ...frame,
          paddingHorizontal: theme.space['6'],
          paddingBottom: bottom + theme.space['4'],
        }}
      >
        <OfflineNotice loaded={false} />
        <ErrorState
          text={t(message.key, message.params)}
          onRetry={() => profile.retry()}
          onHelp={() => router.push('/help')}
          retrying={state.retrying}
        />
      </View>
    );
  }
  return (
    <View
      testID="about-you-loading"
      style={{
        ...frame,
        paddingHorizontal: theme.space['6'],
        paddingBottom: bottom + theme.space['4'],
      }}
    >
      <OfflineNotice loaded={false} />
      <Skeleton screen={t('onboarding.aboutYou.title')} rows={3} testID="about-you-skeleton" />
    </View>
  );
}
