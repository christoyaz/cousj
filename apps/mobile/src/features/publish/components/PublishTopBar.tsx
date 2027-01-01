// The publish steps' small top bar (05 M16, S0-100: "the top bar shows 1 of 3"; the S7 boards): Back, the
// title "Offer a ride" (a header) and the step count at the end edge, below the status bar. On Android,
// Material's small bar as the Android boards draw it: the back arrow at the start, the navy title after it.
// On the iPhone, as 07 §5.12 (S0-62) and the iOS boards draw it: a round back button and the title centred
// in the label colour, not navy. 07's `AppTopBar` is not built yet; this holds only what the publish boards
// draw. Waiting for the student: the iPhone's back chevron has no icon name in the map (07 §4's `back` is the
// arrow), so the round button holds the arrow until one is added (decisions log, Sat 28 Nov 2026).
import { Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppText, TopBarFrame } from '../../../ui';

/** Publishing takes 3 steps: M16, M19, M20 (S0-100). */
export const PUBLISH_STEPS = 3;

export interface PublishTopBarProps {
  step: number;
  onBack: () => void;
}

export function PublishTopBar({ step, onBack }: PublishTopBarProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const ios = Platform.OS === 'ios';
  return (
    <TopBarFrame>
      <AppIconButton
        icon="back"
        color={ios ? 'onSurface' : 'primary'}
        outlined={ios}
        accessibilityLabel={t('common.back.a11y')}
        onPress={onBack}
        testID="publish-back"
      />
      <AppText
        role="screenTitle"
        style={{
          flex: 1,
          color: ios ? theme.colors.onSurface : theme.colors.primary,
          textAlign: ios ? 'center' : 'auto',
        }}
      >
        {t('publish.title')}
      </AppText>
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {t('publish.step', { step, total: PUBLISH_STEPS })}
      </AppText>
    </TopBarFrame>
  );
}
