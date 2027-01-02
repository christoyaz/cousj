// M45, Profile photo (05 M45; review-log X1-8, X1-13: a sheet over M44): the guidance, Choose from your photos
// and, only while there is a photo, Remove photo. The library only (no camera permission). While a write runs
// the sheet cannot be closed.
import { tokens } from '@cousj/design-tokens';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, ModalSheet } from '../../../ui';

export interface PhotoSheetProps {
  visible: boolean;
  onDismiss: () => void;
  hasPhoto: boolean;
  busy: boolean;
  /** Offline: neither action can reach the server. */
  disabled?: boolean;
  /** The last write's refusal, already translated. */
  error: string | null;
  onChoose: () => void;
  onRemove: () => void;
}

export function PhotoSheet({
  visible,
  onDismiss,
  hasPhoto,
  busy,
  disabled = false,
  error,
  onChoose,
  onRemove,
}: PhotoSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  return (
    <ModalSheet visible={visible} onDismiss={onDismiss} busy={busy} testID="photo-sheet">
      <View
        style={{
          paddingHorizontal: tokens.layout.gutter,
          paddingBottom: theme.space['4'],
          gap: theme.space['3'],
        }}
      >
        <AppText role="sectionTitle" accessibilityRole="header">
          {t('profile.photo.title')}
        </AppText>
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('profile.photo.guidance')}
        </AppText>
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('photo.explainer')}
        </AppText>
        {error === null ? null : (
          <AppText
            role="body"
            accessibilityRole="alert"
            style={{ color: theme.colors.error }}
            testID="photo-sheet-error"
          >
            {error}
          </AppText>
        )}
        <AppButton
          label={t('profile.photo.choose')}
          onPress={onChoose}
          loading={busy}
          disabled={disabled}
          testID="photo-sheet-choose"
        />
        {hasPhoto ? (
          <AppButton
            variant="destructiveText"
            label={t('profile.photo.remove')}
            onPress={onRemove}
            disabled={disabled || busy}
            testID="photo-sheet-remove"
          />
        ) : null}
      </View>
    </ModalSheet>
  );
}
