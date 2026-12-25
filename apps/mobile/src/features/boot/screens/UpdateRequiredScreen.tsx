// M10 "Update required / maintenance" (05 §5 M10, S0-82): both states keep the splash: a white screen,
// USJ's full logo in the middle (160 wide, decorative: the sentence carries the meaning), the sentence
// under it in ink, then its filled 48 dp button across the page, 32 dp from each side, as the S4-Blocked
// boards draw it: Update (the download icon) or Try again (the refresh icon). It scrolls at a large text.
// Emergency (X5) is a red text button at the bottom while its flag is on. A pure screen: the actions are the caller's.
import { Image, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import logo from '../../../../assets/brand/splash-usj.png';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText } from '../../../ui';

const LOGO_WIDTH = 160; // S0-82: "USJ's full logo in the middle (160)"
// Both sides are set: Image puts the picture's own size (1024 x 408) under the style, and Yoga lets an
// aspectRatio derive the width from that height, which drew the logo 1024 wide on the device.
const LOGO_HEIGHT = (LOGO_WIDTH * 408) / 1024; // the picture's own height over its width

export type UpdateRequiredScreenProps = {
  /** X5: "Emergency" at the bottom, while features.urgence is on (S0-82). */
  onEmergency?: () => void;
} & (
  | {
      kind: 'update';
      /** Called when Update is pressed; the caller decides what it does (a store link, or the boot again). */
      onUpdate: () => void;
      /** True while the boot Update started runs again: Update is busy and disabled. */
      retrying?: boolean;
    }
  | {
      kind: 'maintenance';
      /** When the maintenance ends, already formatted in Beirut time ("06:00"). */
      until: string;
      onRetry: () => void;
      /** True while the retry runs: Try again is busy and disabled. */
      retrying?: boolean;
    }
);

export function UpdateRequiredScreen(props: UpdateRequiredScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  return (
    // A scroll view, so a large text that does not fit scrolls; when it fits, the content is centred.
    <ScrollView
      testID="update.page"
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: top,
        paddingBottom: bottom,
        paddingHorizontal: theme.space['7'], // 32 dp, as the S4-Blocked boards draw the button's sides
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
        testID="update.logo"
      />
      <AppText role="body" style={{ color: theme.colors.onSurface, textAlign: 'center' }}>
        {props.kind === 'update'
          ? t('update.required.message')
          : t('update.maintenance.message', { time: props.until })}
      </AppText>
      {/* The boards' button is 48 dp (md); this wrapper gives it the page's width. */}
      <View testID="update.actionBox" style={{ alignSelf: 'stretch' }}>
        {props.kind === 'update' ? (
          <AppButton
            icon="export"
            label={t('update.required.action')}
            onPress={props.onUpdate}
            loading={props.retrying ?? false}
            testID="update.action"
          />
        ) : (
          <AppButton
            icon="refresh"
            label={t('common.tryAgain')}
            onPress={props.onRetry}
            loading={props.retrying ?? false}
            testID="update.action"
          />
        )}
      </View>
      {props.onEmergency === undefined ? null : (
        <AppButton
          variant="destructiveText"
          label={t('emergency.button.a11y')}
          onPress={props.onEmergency}
          testID="update.emergency"
        />
      )}
    </ScrollView>
  );
}
