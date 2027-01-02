// The small top bar of a page with a back control (07 §5.12, S0-62), below the status bar: on Android Material's
// 64 dp bar, the back arrow 4 dp from the edge and the navy title at 56 dp; on the iPhone the 48 dp row with the
// title in the label colour, centred with a round back button where a board draws it so.
import { tokens } from '@cousj/design-tokens';
import { type ReactNode } from 'react';
import { Platform, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/theme';
import { AppIconButton } from './AppIconButton';
import { AppText } from './AppText';
import { hiddenFromAccessibility } from './state';

/** Material's small top app bar. */
const ANDROID_HEIGHT = 64;

export interface SmallTopBarProps {
  title: string;
  onBack: () => void;
  /** The back control's name ("Back"), translated by the caller. */
  backLabel: string;
  backTestID?: string;
  /** What stands at the end edge (the publish steps' count). */
  end?: ReactNode;
  titleIsHeader?: boolean;
  /** The iPhone's boards that draw a round back button and a centred title (M16, M22). */
  centredOnIos?: boolean;
  /** A sheet of the page is open: the bar behind it is not read. */
  hidden?: boolean;
  testID?: ViewProps['testID'];
}

export function SmallTopBar({
  title,
  onBack,
  backLabel,
  backTestID,
  end,
  titleIsHeader = false,
  centredOnIos = false,
  hidden = false,
  testID,
}: SmallTopBarProps) {
  const theme = useAppTheme();
  const { top } = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  const centred = ios && centredOnIos;
  return (
    <View
      testID={testID}
      {...(hidden ? hiddenFromAccessibility : {})}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: centred ? theme.space['2'] : theme.space['1'],
        paddingTop: top,
        paddingStart: centred ? tokens.layout.gutter : theme.space['1'],
        // The boards that centre the iPhone's title (find, publish) end at the gutter; the card pages at 4 dp.
        paddingEnd: centredOnIos ? tokens.layout.gutter : theme.space['1'],
        minHeight: top + (ios ? theme.size.touchMin : ANDROID_HEIGHT),
        backgroundColor: theme.colors.surface,
      }}
    >
      <AppIconButton
        icon="back"
        color={centred ? 'onSurface' : undefined}
        outlined={centred}
        accessibilityLabel={backLabel}
        onPress={onBack}
        testID={backTestID}
      />
      <AppText
        role="screenTitle"
        {...(titleIsHeader ? { accessibilityRole: 'header' as const } : {})}
        style={{
          flex: 1,
          color: ios ? theme.colors.onSurface : theme.colors.primary,
          textAlign: centred ? 'center' : 'auto',
        }}
      >
        {title}
      </AppText>
      {end}
      {/* Keeps a centred title centred: as wide as the back button. */}
      {centred && end === undefined ? <View style={{ width: theme.size.touchMin }} /> : null}
    </View>
  );
}
