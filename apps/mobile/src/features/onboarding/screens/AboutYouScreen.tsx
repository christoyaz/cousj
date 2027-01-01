// M06b, "About you" (05 M06b, S0-141; the S4-FirstRun board): the second first-run page, after "Before you
// start". The headline, then Faculty and Campus, each a drop-down field (S0-141; DropdownField), and Continue in the action bar, grey until both are chosen. Neither has a
// None: the page asks for both (02 S0-124b). The route reads the lists and the member's profile and passes
// them in; a group that has not loaded is a placeholder and a failed one S-ERR with Try again, so the other
// group stays usable. The page draws its own top inset and surface, as the other first-run pages do; while
// the save runs the fields are locked. The chosen faculty shows on the member's profile and person card only; the campus is
// for the member alone (02 `home_campus_id`).
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { ActionBar, AppText, DropdownField, ErrorState, Skeleton } from '../../../ui';
import { OfflineNotice } from '../../connection';
import { PageHeadline } from '../components/PageHeadline';

/** One of the two groups: not loaded yet, failed to load, or ready to choose from. */
export type ChoiceGroup =
  | { status: 'loading' }
  | {
      status: 'error';
      /** The mapped message, already translated. */
      text: string;
      retrying: boolean;
      onRetry: () => void;
      /** Opens the help (M67). */
      onHelp: () => void;
    }
  | {
      status: 'ready';
      /** The options by name, in the server's order. `id` is what the server takes (a code or an id). */
      options: readonly { id: string; name: string }[];
      /** The chosen `id`; null when none is chosen yet. */
      selected: string | null;
      onSelect: (id: string) => void;
    };

export interface AboutYouScreenProps {
  faculty: ChoiceGroup;
  campus: ChoiceGroup;
  /** Continue, once both are chosen. */
  onContinue: () => void;
  /** The save is running: Continue is busy. */
  saving: boolean;
  /** A snackbar for the route (a refusal), drawn just above the action bar. */
  notice?: ReactNode;
}

interface GroupProps {
  /** Already translated: the group's title, what its empty field says, its hint, and the loading name. */
  title: string;
  placeholder: string;
  hint: string;
  loadingScreen: string;
  group: ChoiceGroup;
  /** The save is running: the fields stay as they were sent. */
  locked: boolean;
  testID: string;
}

function Group({ title, placeholder, hint, loadingScreen, group, locked, testID }: GroupProps) {
  const theme = useAppTheme();
  if (group.status === 'ready') {
    return (
      <View style={{ gap: theme.space['1'] }}>
        <DropdownField
          label={title}
          placeholder={placeholder}
          options={group.options.map((option) => ({ value: option.id, label: option.name }))}
          selected={group.selected}
          onSelect={group.onSelect}
          disabled={locked}
          testID={testID}
        />
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {hint}
        </AppText>
      </View>
    );
  }
  return (
    <View style={{ gap: theme.space['3'] }}>
      <AppText role="sectionTitle" style={{ color: theme.colors.onSurfaceVariant }}>
        {title}
      </AppText>
      {group.status === 'loading' ? (
        <Skeleton screen={loadingScreen} rows={1} testID={`${testID}-loading`} />
      ) : (
        <ErrorState
          text={group.text}
          onRetry={group.onRetry}
          onHelp={group.onHelp}
          retrying={group.retrying}
          testID={`${testID}-error`}
        />
      )}
    </View>
  );
}

export function AboutYouScreen({
  faculty,
  campus,
  onContinue,
  saving,
  notice,
}: AboutYouScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const chosen =
    faculty.status === 'ready' &&
    faculty.selected !== null &&
    campus.status === 'ready' &&
    campus.selected !== null;
  return (
    <View
      testID="about-you-screen"
      style={{ flex: 1, backgroundColor: theme.colors.surface, paddingTop: top + theme.space['6'] }}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.space['6'],
          paddingBottom: theme.space['6'],
          gap: theme.space['6'],
        }}
      >
        <View style={{ gap: theme.space['2'] }}>
          <PageHeadline text={t('onboarding.aboutYou.title')} />
          <AppText role="body" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('onboarding.aboutYou.intro')}
          </AppText>
        </View>
        <OfflineNotice />
        <Group
          title={t('onboarding.aboutYou.faculty.title')}
          placeholder={t('profile.edit.field.faculty.placeholder')}
          hint={t('onboarding.aboutYou.faculty.hint')}
          loadingScreen={t('onboarding.aboutYou.faculty.loading.screen')}
          group={faculty}
          locked={saving}
          testID="about-you-faculty"
        />
        <Group
          title={t('onboarding.aboutYou.campus.title')}
          placeholder={t('profile.edit.field.campus.placeholder')}
          hint={t('onboarding.aboutYou.campus.hint')}
          loadingScreen={t('onboarding.aboutYou.campus.loading.screen')}
          group={campus}
          locked={saving}
          testID="about-you-campus"
        />
      </ScrollView>
      {/* A zero-height strip on the bar's top edge: the snackbar grows upward from it, 8 dp clear (07 §5.10). */}
      <View pointerEvents="box-none" style={{ height: 0 }}>
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', start: 0, end: 0, bottom: theme.space['2'] }}
        >
          {notice}
        </View>
      </View>
      <ActionBar
        primary={{
          label: t('common.continue'),
          onPress: onContinue,
          disabled: !chosen,
          loading: saving,
        }}
      />
    </View>
  );
}
