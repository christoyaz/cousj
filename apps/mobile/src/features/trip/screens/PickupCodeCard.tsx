// The passenger's pickup code on M36 (03 BK-5; DS-07): the four digits the driver types at the pickup, large and
// read aloud one by one, with a line that says who to show them to. Once the driver has used the code it says so and
// shows no digits; a code the server closed (five wrong tries) says the ride goes on without it. Fed by props:
// usePickupCode reads the code. Nothing here logs, stores or copies the digits.
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppText } from '../../../ui';
import type { PickupCodeView } from '../usePickupCode';

export interface PickupCodeCardProps {
  code: PickupCodeView;
  /** The driver's full name (CLAUDE.md: another member's full name shows in every ride context). */
  driver: string;
}

const LINE = {
  used: tk('tripday.code.used'),
  locked: tk('tripday.code.locked.passenger'),
} as const;

export function PickupCodeCard({ code, driver }: PickupCodeCardProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  if (code.kind === 'none') return null;
  const grey = { color: theme.colors.onSurfaceVariant };
  if (code.kind !== 'open') {
    return (
      <View accessible style={{ minHeight: theme.size.touchMin, justifyContent: 'center' }}>
        <AppText role="body" testID="tripday.code.state">
          {t(LINE[code.kind], { name: driver })}
        </AppText>
      </View>
    );
  }
  return (
    <View
      testID="tripday.code"
      accessible
      accessibilityLabel={t('tripday.code.a11y', { digits: code.code.split('').join(' ') })}
      style={{
        gap: theme.space['1'],
        padding: theme.space['3'],
        borderRadius: tokens.radius.md,
        backgroundColor: theme.colors.surfaceVariant,
      }}
    >
      <AppText role="secondary" style={grey}>
        {t('tripday.code.title')}
      </AppText>
      <AppText role="screenTitleLarge" accessibilityRole="text">
        {code.code}
      </AppText>
      <AppText role="secondary" style={grey}>
        {t('tripday.code.hint', { name: driver })}
      </AppText>
    </View>
  );
}
