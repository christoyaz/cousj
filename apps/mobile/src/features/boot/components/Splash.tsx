// The splash layout of the launch screens (S0-73, S0-82): a white page, USJ's full logo in the middle (160
// wide, decorative: the sentence carries the meaning), the sentence under it in ink and, while something
// runs, the small navy spinner beside nothing else (the one spinner outside a button, S0-73). It scrolls at
// a large text. "Signing you in…" (M03) and M01's problem states use it.
import { Image, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import logo from '../../../../assets/brand/splash-usj.png';
import { useAppTheme } from '../../../theme/theme';
import { AppProgress, AppText, useAnnounce } from '../../../ui';

const LOGO_WIDTH = 160; // S0-73, S0-82: the logo as drawn on "Signing you in…" and the launch problems
// Both sides are set: with only a width, Yoga took the picture's own height and drew it about 1024 wide.
const LOGO_HEIGHT = (LOGO_WIDTH * 408) / 1024;

export interface SplashProps {
  /** The sentence, already translated. */
  text: string;
  /** True while the work runs: the spinner shows. */
  busy?: boolean;
  testID?: string;
}

export function Splash({ text, busy = false, testID = 'splash' }: SplashProps) {
  const theme = useAppTheme();
  const { top, bottom } = useSafeAreaInsets();
  useAnnounce(text);
  return (
    <ScrollView
      testID={testID}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: top,
        paddingBottom: bottom,
        paddingHorizontal: theme.space['7'],
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.space['6'],
      }}
    >
      <Image
        source={logo}
        resizeMode="contain"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ width: LOGO_WIDTH, height: LOGO_HEIGHT }}
        testID={`${testID}.logo`}
      />
      {busy ? <AppProgress /> : null}
      <AppText
        role="body"
        accessibilityLiveRegion="polite"
        style={{ color: theme.colors.onSurface, textAlign: 'center' }}
      >
        {text}
      </AppText>
    </ScrollView>
  );
}
