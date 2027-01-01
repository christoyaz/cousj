// The page chrome of Profile's two list pages, "Blocked members" (M63b) and "My reports" (M62b): a card with its
// own bar, Back and the title (07 §5.12, as M44's page draws it), and the list underneath. Pure; the caller says
// where Back goes. The list sits above the system bar.
import { type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppText, useSmallBarMinHeight } from '../../../ui';

export interface ListPageFrameProps {
  title: string;
  onBack: () => void;
  testID: string;
  /** A sheet of the page asks: the bar behind it is not read (ConfirmSheet leaves that to its screen). */
  barHidden?: boolean;
  /** The page ends in an ActionBar, which pads for the system bar itself. */
  ownsBottomInset?: boolean;
  children: ReactNode;
}

export function ListPageFrame({
  title,
  onBack,
  testID,
  barHidden = false,
  ownsBottomInset = false,
  children,
}: ListPageFrameProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const barMinHeight = useSmallBarMinHeight();
  return (
    <View testID={testID} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        accessibilityElementsHidden={barHidden}
        importantForAccessibility={barHidden ? 'no-hide-descendants' : 'auto'}
        style={{
          paddingTop: top,
          minHeight: barMinHeight,
          paddingHorizontal: theme.space['1'],
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['1'],
        }}
      >
        <AppIconButton
          icon="back"
          accessibilityLabel={t('common.back.a11y')}
          onPress={onBack}
          testID={`${testID}-back`}
        />
        {/* Navy on Android, the label colour on the iPhone (07 §5.12, S0-62). */}
        <AppText
          role="screenTitle"
          style={{
            flex: 1,
            color: Platform.OS === 'ios' ? theme.colors.onSurface : theme.colors.primary,
          }}
        >
          {title}
        </AppText>
      </View>
      <View style={{ flex: 1, paddingBottom: ownsBottomInset ? 0 : bottom }}>{children}</View>
    </View>
  );
}
