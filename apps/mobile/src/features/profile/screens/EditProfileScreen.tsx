// M44, Edit profile (05 M44 as amended by S0-124 and S0-124b; the S11-Profile board; a11y annotations M44):
// the avatar; "From your USJ account", the full name and the USJ e-mail, read-only, each with a lock the
// screen reader skips and read as one text ("Full name, Maya Khoury"); "Your rides · only you see these",
// the Home row, its label over the place (→ M17). No role field (S0-19) and no Verified line (S0-35: earned, never edited). The title
// and back arrow are the route's top bar, and Save its action bar; the route reads `get_my_profile` and passes
// the data in. Faculty (S0-36; required, 02 S0-124b, so there is no None) is a drop-down field (S0-141;
// DropdownField): the member's own choice,
// shown on the profile and the person card only. The Home row and its heading are drawn only when the caller
// gives `onEditHome`: no home pin is stored yet, and M17 has no purpose for it. Campus is the same kind of
// field (required too; only the member sees it). The Car row
// (X1, S0-129) is drawn only with `onEditCar`, and Change photo (→ M45) only with `onChangePhoto`.
import { tokens } from '@cousj/design-tokens';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppIcon,
  AppText,
  Avatar,
  DropdownField,
  ErrorState,
  ListRow,
  Skeleton,
} from '../../../ui';

/** M44's Faculty and Campus: not loaded yet, failed to load, or ready to choose from. */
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
      /** The chosen code; null while the member has none stored. */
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
  /** The default car in words; null or left out while there is none. */
  carLabel?: string | null;
  /** Opens My cars. Left out: no Car row (the extra is off, or the cars are not read). */
  onEditCar?: () => void;
  /** Left out: no Faculty section. */
  faculty?: FacultyChoice;
  /** The home campus, its `code` the campus id. Left out: no Campus section. */
  campus?: FacultyChoice;
  /** The member's own photo's link; none shows the initials. */
  photoUri?: string | null;
  /** Opens M45's sheet. Left out: no Change photo (the extra is off). */
  onChangePhoto?: () => void;
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  // One name of the visible label and value, joined as ListRow joins its title and line (WCAG 2.5.3).
  const name = `${label}, ${value}`;
  return (
    <View
      accessible
      accessibilityLabel={name}
      accessibilityHint={t('profile.edit.field.locked')}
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

function ChoiceSection({
  choice,
  title,
  hint,
  placeholder,
  loading,
  testID,
}: {
  choice: FacultyChoice;
  title: string;
  placeholder: string;
  hint: string;
  loading: string;
  testID: string;
}) {
  const theme = useAppTheme();
  if (choice.status === 'ready') {
    return (
      <View
        style={{
          paddingHorizontal: tokens.layout.gutter,
          paddingTop: theme.space['2'],
          gap: theme.space['1'],
        }}
      >
        <DropdownField
          label={title}
          placeholder={placeholder}
          options={choice.options.map((option) => ({ value: option.code, label: option.name }))}
          selected={choice.selected}
          onSelect={choice.onSelect}
          testID={testID}
        />
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {hint}
        </AppText>
      </View>
    );
  }
  return (
    <>
      <SectionTitle title={title} />
      <View style={{ paddingHorizontal: tokens.layout.gutter, gap: theme.space['3'] }}>
        {choice.status === 'loading' ? (
          <Skeleton screen={loading} rows={1} testID={`${testID}-loading`} />
        ) : (
          <ErrorState
            text={choice.text}
            onRetry={choice.onRetry}
            onHelp={choice.onHelp}
            retrying={choice.retrying}
            testID={`${testID}-error`}
          />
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
  carLabel = null,
  onEditCar,
  faculty,
  campus,
  photoUri = null,
  onChangePhoto,
}: EditProfileScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: theme.space['6'] }}>
      <View style={{ alignItems: 'center', paddingTop: theme.space['4'] }}>
        <Avatar name={fullName} size="lg" uri={photoUri} />
        {onChangePhoto === undefined ? null : (
          <AppButton
            variant="text"
            label={t('profile.photo.change')}
            onPress={onChangePhoto}
            testID="profile-edit-photo"
          />
        )}
      </View>
      <SectionTitle title={t('profile.edit.fromUsj')} />
      <ReadOnlyField label={t('profile.edit.field.fullName')} value={fullName} />
      <ReadOnlyField label={t('profile.edit.field.email')} value={email} />
      {faculty === undefined ? null : (
        <ChoiceSection
          choice={faculty}
          title={t('profile.edit.faculty.title')}
          placeholder={t('profile.edit.field.faculty.placeholder')}
          hint={t('profile.edit.faculty.hint')}
          loading={t('profile.edit.faculty.loading.screen')}
          testID="profile-edit-faculty"
        />
      )}
      {campus === undefined ? null : (
        <ChoiceSection
          choice={campus}
          title={t('profile.edit.campus.title')}
          placeholder={t('profile.edit.field.campus.placeholder')}
          hint={t('profile.edit.campus.hint')}
          loading={t('profile.edit.campus.loading.screen')}
          testID="profile-edit-campus"
        />
      )}
      {onEditHome === undefined && onEditCar === undefined ? null : (
        <SectionTitle title={t('profile.edit.ridesSection')} />
      )}
      {onEditHome === undefined ? null : (
        <>
          {/* The label small over the place, as the fields above (the board); "Home" alone when none is set. */}
          <ListRow
            overline={homeLabel === null ? undefined : t('profile.edit.field.home')}
            title={homeLabel ?? t('profile.edit.field.home')}
            leading={<AppIcon name="tab.home" />}
            onPress={onEditHome}
            testID="profile-edit-home"
          />
        </>
      )}
      {onRemoveHome === undefined ? null : (
        <AppButton
          variant="text"
          label={t('profile.edit.home.remove')}
          onPress={onRemoveHome}
          testID="profile-edit-home-remove"
        />
      )}
      {onEditCar === undefined ? null : (
        <ListRow
          overline={carLabel === null ? undefined : t('profile.edit.field.car')}
          title={carLabel ?? t('profile.edit.field.car')}
          leading={<AppIcon name="car.details" />}
          onPress={onEditCar}
          testID="profile-edit-car"
        />
      )}
    </ScrollView>
  );
}
