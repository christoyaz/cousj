// M44, Edit profile (05 M44 as amended by S0-124 and S0-124b; the S11-Profile board; a11y annotations M44):
// the avatar; "From your USJ account", the full name and the USJ e-mail, read-only, each with a lock the
// screen reader skips and read as one text ("Full name, Maya Khoury"); "Your rides · only you see these",
// the Home row, its label over the place (→ M17). No role field (S0-19) and no Verified line (S0-35: earned, never edited). The title
// and back arrow are the route's top bar, and Save its action bar; the route reads `get_my_profile` and passes
// the data in. Faculty (optional, S0-20, S0-36) is a group of radio chips, None first, in place of the
// dropdown 05 M44 draws (no dropdown or list sheet in `src/ui`; decisions log, B26): the member's own choice,
// shown on the profile and the person card only. The Home row and its heading are drawn only when the caller
// gives `onEditHome`: no home pin is stored yet, and M17 has no purpose for it. Campus, the Car row and Change
// photo (X1) wait (decisions log, B26).
import { tokens } from '@cousj/design-tokens';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppIcon,
  AppText,
  Avatar,
  ErrorState,
  ListRow,
  Skeleton,
  ToggleChip,
} from '../../../ui';

/** M44's Faculty (optional): not loaded yet, failed to load, or ready to choose from. */
export type FacultyChoice =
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
      /** The faculty names as the server lists them, in its order. */
      options: readonly { code: string; name: string }[];
      /** The chosen code; null is None. */
      selected: string | null;
      onSelect: (code: string | null) => void;
    };

export interface EditProfileScreenProps {
  /** From the IdP, read-only (05 M44). */
  fullName: string;
  /** The member's own USJ e-mail, which `get_my_profile` returns to them alone. */
  email: string;
  /** The label of the member's home pin; null when none is set. */
  homeLabel?: string | null;
  /** Opens the home pin (M17). Left out: no Home row and no "Your rides" heading. */
  onEditHome?: () => void;
  /** Given only while a home point is saved. */
  onRemoveHome?: () => void;
  /** Left out: no Faculty section. */
  faculty?: FacultyChoice;
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  const theme = useAppTheme();
  // One name of the visible label and value, joined as ListRow joins its title and line (WCAG 2.5.3).
  const name = `${label}, ${value}`;
  return (
    <View
      accessible
      accessibilityLabel={name}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space['4'],
        minHeight: tokens.layout.listRowTwoLine,
        paddingHorizontal: tokens.layout.gutter,
        paddingVertical: theme.space['2'],
      }}
    >
      <View style={{ flex: 1 }}>
        <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
          {label}
        </AppText>
        <AppText role="body" style={{ color: theme.colors.onSurface }}>
          {value}
        </AppText>
      </View>
      <AppIcon name="held" />
    </View>
  );
}

function SectionTitle({ title }: { title: string }) {
  const theme = useAppTheme();
  return (
    <AppText
      role="sectionTitle"
      style={{
        color: theme.colors.onSurfaceVariant,
        paddingHorizontal: tokens.layout.gutter,
        paddingTop: theme.space['4'],
        paddingBottom: theme.space['2'],
      }}
    >
      {title}
    </AppText>
  );
}

function FacultySection({ choice }: { choice: FacultyChoice }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const title = t('profile.edit.faculty.title');
  return (
    <>
      <SectionTitle title={title} />
      <View style={{ paddingHorizontal: tokens.layout.gutter, gap: theme.space['3'] }}>
        {choice.status === 'loading' ? (
          <Skeleton
            screen={t('profile.edit.faculty.loading.screen')}
            rows={1}
            testID="profile-edit-faculty-loading"
          />
        ) : choice.status === 'error' ? (
          <ErrorState
            text={choice.text}
            onRetry={choice.onRetry}
            onHelp={choice.onHelp}
            retrying={choice.retrying}
            testID="profile-edit-faculty-error"
          />
        ) : (
          <>
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('profile.edit.faculty.hint')}
            </AppText>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={title}
              style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space['2'] }}
            >
              <ToggleChip
                kind="radio"
                label={t('profile.edit.faculty.none')}
                checked={choice.selected === null}
                onChange={(on) => {
                  if (on) choice.onSelect(null);
                }}
                testID="profile-edit-faculty-none"
              />
              {choice.options.map((option) => (
                <ToggleChip
                  key={option.code}
                  kind="radio"
                  label={option.name}
                  checked={choice.selected === option.code}
                  onChange={(on) => {
                    if (on) choice.onSelect(option.code);
                  }}
                  testID={`profile-edit-faculty-${option.code}`}
                />
              ))}
            </View>
          </>
        )}
      </View>
    </>
  );
}

export function EditProfileScreen({
  fullName,
  email,
  homeLabel = null,
  onEditHome,
  onRemoveHome,
  faculty,
}: EditProfileScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: theme.space['6'] }}>
      <View style={{ alignItems: 'center', paddingTop: theme.space['4'] }}>
        <Avatar name={fullName} size="lg" />
      </View>
      <SectionTitle title={t('profile.edit.fromUsj')} />
      <ReadOnlyField label={t('profile.edit.field.fullName')} value={fullName} />
      <ReadOnlyField label={t('profile.edit.field.email')} value={email} />
      {faculty === undefined ? null : <FacultySection choice={faculty} />}
      {onEditHome === undefined ? null : (
        <>
          <SectionTitle title={t('profile.edit.ridesSection')} />
          {/* The label small over the place, as the fields above (the board); "Home" alone when none is set. */}
          <ListRow
            overline={homeLabel === null ? undefined : t('profile.edit.field.home')}
            title={homeLabel ?? t('profile.edit.field.home')}
            leading={<AppIcon name="tab.home" />}
            onPress={onEditHome}
            testID="profile-edit-home"
          />
          {onRemoveHome === undefined ? null : (
            <AppButton
              variant="text"
              label={t('profile.edit.home.remove')}
              onPress={onRemoveHome}
              testID="profile-edit-home-remove"
            />
          )}
        </>
      )}
    </ScrollView>
  );
}
