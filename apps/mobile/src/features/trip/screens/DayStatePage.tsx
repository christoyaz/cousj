// The page of the trip day (M36) and of Navigate (M37) while the first read runs or after it failed: they are routes
// without a stack header, so the page draws its own Back (a way out of an error, 05 §4.1 S-ERR) over the
// placeholder or the error, in the place it has on the trip day itself.
import { tokens } from '@cousj/design-tokens';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton } from '../../../ui';

export function DayStatePage({
  onBack,
  testID,
  children,
}: {
  onBack: () => void;
  testID: string;
  children: ReactNode;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        style={{
          // where the trip day itself draws its Back, so it does not jump when the page loads
          paddingTop: top + theme.space['2'],
          paddingStart: tokens.layout.gutter,
          minHeight: top + theme.space['2'] + theme.size.touchMin,
          alignItems: 'flex-start',
        }}
      >
        <AppIconButton
          icon="back"
          color="onSurface"
          outlined
          accessibilityLabel={t('common.back.a11y')}
          onPress={onBack}
          testID={`${testID}.back`}
        />
      </View>
      <View style={{ flex: 1, paddingHorizontal: tokens.layout.gutter }}>{children}</View>
    </View>
  );
}
