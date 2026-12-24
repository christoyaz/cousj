// M01's server-unreachable state (05 M01, S0-82): it keeps the splash: a white screen, USJ's full logo in the
// middle (160 wide, decorative: the sentence carries the meaning), "We can't reach CoUSJ right now." under it
// in ink, Try again (filled navy, full width, 32 dp from each side, as M10's button) and Get help (navy text)
// at the bottom, in the same place as on every error (S-ERR, WCAG 3.2.6). It scrolls at a large text. A pure
// screen: the actions are the caller's (BootCover).
import { Image, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import logo from '../../../../assets/brand/splash-usj.png';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, useAnnounce } from '../../../ui';

const LOGO_WIDTH = 160; // S0-82: "USJ's full logo in the middle (160)"
// Both sides are set, as on M10: Image puts the picture's own size under the style otherwise.
const LOGO_HEIGHT = (LOGO_WIDTH * 408) / 1024; // the picture's own height over its width

export interface BootUnreachableScreenProps {
  onRetry: () => void;
  onHelp: () => void;
  /** True while the boot runs again: Try again is busy and disabled. */
  retrying?: boolean;
}

export function BootUnreachableScreen({
  onRetry,
  onHelp,
  retrying = false,
}: BootUnreachableScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const message = t('boot.unreachable.message');
  useAnnounce(message, { interrupt: true });
  return (
    <ScrollView
      testID="boot.unreachable"
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: top,
        paddingBottom: bottom + theme.space['4'],
        paddingHorizontal: theme.space['7'],
      }}
    >
      <View
        style={{
          flexGrow: 1,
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
          testID="boot.unreachable.logo"
        />
        <AppText
          role="body"
          accessibilityLiveRegion="assertive"
          style={{ color: theme.colors.onSurface, textAlign: 'center' }}
        >
          {message}
        </AppText>
        <View style={{ alignSelf: 'stretch' }}>
          <AppButton
            icon="refresh"
            label={t('common.tryAgain')}
            onPress={onRetry}
            loading={retrying}
            testID="boot.unreachable.retry"
          />
        </View>
      </View>
      <AppButton
        variant="text"
        label={t('common.getHelp')}
        onPress={onHelp}
        testID="boot.unreachable.help"
      />
    </ScrollView>
  );
}
