// The page chrome of Profile's two list pages, "Blocked members" (M63b) and "My reports" (M62b): a card with its
// own bar, Back and the title (07 §5.12, as M44's page draws it), and the list underneath. Pure; the caller says
// where Back goes. The list sits above the system bar.
import { type ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { SmallTopBar } from '../../../ui';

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
  const { bottom } = useSafeAreaInsets();
  return (
    <View testID={testID} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <SmallTopBar
        title={title}
        onBack={onBack}
        backLabel={t('common.back.a11y')}
        backTestID={`${testID}-back`}
        hidden={barHidden}
      />
      <View style={{ flex: 1, paddingBottom: ownsBottomInset ? 0 : bottom }}>{children}</View>
    </View>
  );
}
