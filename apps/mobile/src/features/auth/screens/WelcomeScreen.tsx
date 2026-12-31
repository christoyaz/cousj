// M02, the sign-in page (05 M02 as amended by S0-73, S0-74, S0-75, S0-76): a white page, USJ's full logo
// (200 wide) in the upper middle, the headline, the message box (refused, offline) when there is one, the
// sign-in button across a column inset 32 dp, and the members line under it, or a state line in its place
// (cancelled, session ended, the offline reason). An IdP or Auth error is the error state (S-ERR) whose Try
// again starts the sign-in again. Membership is plain text, never a badge. A pure screen: the caller runs
// the sign-in and gives the state. Help sits at the bottom (S0-76) and "cancelled" is said aloud (07 4.1.3).
// The Privacy notice and Community charter links wait for the bundled copy M66 shows before sign-in (Q84 b).
import { tokens } from '@cousj/design-tokens';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import logo from '../../../../assets/brand/splash-usj.png';
import { errorText, type AppError, type ErrorText } from '../../../lib/errors';
import { useBrandStyle } from '../../../theme/brand-font';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, ErrorState, StatusStrip } from '../../../ui';
import { useTopOffset } from '../../../ui/RibbonFrame';

/** Wider than an Inter ExtraBold lower-case letter runs, as a share of the font size. */
const EM_PER_LETTER = 0.65;

const LOGO_WIDTH = 200; // S0-75: "USJ's full logo (200 wide)"
// Both sides are set: with only a width, Yoga took the picture's own height and drew it about 1024 wide.
const LOGO_HEIGHT = (LOGO_WIDTH * 408) / 1024;

export type WelcomeState =
  | { kind: 'ready'; notice?: 'cancelled' | 'sessionExpired' }
  | { kind: 'busy' }
  | { kind: 'refused' }
  | { kind: 'offline' }
  | { kind: 'error'; message: ErrorText };

/** What a failed sign-in shows on M02 (05 §4.4); `ref` is the reference errors.unknown gives for help. */
export function welcomeStateFor(error: AppError, ref: string): WelcomeState {
  if (error.code === 'auth.cancelled') return { kind: 'ready', notice: 'cancelled' };
  if (error.code === 'auth.session_expired') return { kind: 'ready', notice: 'sessionExpired' };
  if (error.code === 'not_eligible') return { kind: 'refused' };
  // 05 M02: `network` → S-OFF, the offline strip with the button greyed (review round 1).
  if (error.code === 'network' || error.code === 'timeout') return { kind: 'offline' };
  return { kind: 'error', message: errorText(error, ref) };
}

export interface WelcomeScreenProps {
  state: WelcomeState;
  /** Starts the sign-in (05 §6.1 steps 3–6); the screen ignores taps while it is busy or offline. */
  onSignIn: () => void;
  /** Help at the bottom, and Get help under the error state: opens the help screen (M67), which is public. */
  onHelp: () => void;
}

export function WelcomeScreen({ state, onSignIn, onHelp }: WelcomeScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const brand = useBrandStyle('headline');
  // The logo sits 180 dp down an 800 dp board (M02), status bar included; less on a shorter screen, and large
  // text takes its room from here (a scroll view cannot shrink a child).
  const { width, height, fontScale } = useWindowDimensions();
  // Under the environment ribbon the page starts lower by the ribbon's head, status bar included.
  const head = useTopOffset();
  // Once the page does not fit, nothing is kept above the logo: at large text that room only pushes the button
  // further down. Latched per window and text size, so the page does not flip between the two.
  const size = `${width}x${height}x${fontScale}`;
  // The two come from separate callbacks, in either order.
  const viewport = useRef(0);
  const content = useRef(0);
  const [overflows, setOverflows] = useState<string>();
  const lead =
    overflows === size
      ? 0
      : Math.max(
          0,
          Math.round((height * 180) / 800 / Math.max(1, fontScale)) - Math.max(top, head),
        );
  // A word never breaks: the headline grows with the phone's text size only while its longest word fits the
  // column (07 §3.3's capped places).
  const headline = t('auth.welcome.headline');
  const longest = Math.max(...headline.split(/\s+/).map((word) => word.length));
  const column = width - 2 * theme.space['7'];
  const cap = Math.max(1, column / (longest * EM_PER_LETTER * Number(brand.fontSize)));
  const measured = () => {
    if (viewport.current > 0 && content.current > viewport.current + 1) setOverflows(size);
  };
  const page = { flex: 1, backgroundColor: theme.colors.surface };
  const cancelled =
    state.kind === 'ready' && state.notice === 'cancelled' ? t('errors.auth.cancelled') : null;
  useEffect(() => {
    if (cancelled !== null) {
      AccessibilityInfo.announceForAccessibilityWithOptions(cancelled, { queue: true });
    }
  }, [cancelled]);
  if (state.kind === 'error') {
    return (
      <View style={{ ...page, paddingTop: top, paddingBottom: bottom }}>
        <ErrorState
          text={t(state.message.key, state.message.params)}
          onRetry={onSignIn}
          onHelp={onHelp}
        />
      </View>
    );
  }
  const line =
    state.kind === 'offline'
      ? t('auth.welcome.offline.reason')
      : cancelled !== null
        ? cancelled
        : state.kind === 'ready' && state.notice === 'sessionExpired'
          ? t('errors.auth.session_expired')
          : t('auth.welcome.membersOnly');
  // The inset pads around the scroll area, not its content: at large text the button would else start under
  // the system bar, where a tap on it is a tap on Home.
  return (
    <View testID="welcome.frame" style={{ ...page, paddingBottom: bottom }}>
      <ScrollView
        testID="welcome.page"
        onLayout={(event) => {
          viewport.current = event.nativeEvent.layout.height;
          measured();
        }}
        onContentSizeChange={(_width, tall) => {
          content.current = tall;
          measured();
        }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: top,
          paddingHorizontal: theme.space['7'], // the column inset 32 dp (S0-75)
        }}
      >
        <View testID="welcome.column" style={{ flexGrow: 1 }}>
          <View testID="welcome.lead" style={{ height: lead }} />
          <Image
            source={logo}
            resizeMode="contain"
            accessible
            accessibilityRole="image"
            accessibilityLabel={t('common.usjLogo.a11y')}
            style={{ width: LOGO_WIDTH, height: LOGO_HEIGHT, alignSelf: 'center' }}
          />
          <Text
            maxFontSizeMultiplier={cap}
            accessibilityRole="header"
            textBreakStrategy="balanced"
            style={{
              ...brand,
              color: theme.colors.primary,
              textAlign: 'center',
              marginTop: theme.space['6'] + theme.space['1'],
            }}
          >
            {headline}
          </Text>
          {state.kind === 'refused' || state.kind === 'offline' ? (
            <View style={{ height: theme.space['7'] }} />
          ) : null}
          {state.kind === 'refused' ? (
            <StatusStrip
              kind="error"
              line={false}
              text={t('errors.not_eligible')}
              testID="welcome.message"
            />
          ) : null}
          {state.kind === 'offline' ? (
            <StatusStrip kind="neutral" text={t('states.offline.short')} testID="welcome.message" />
          ) : null}
          <View
            style={{
              gap: theme.space['3'],
              // Under a strip the button sits closer (M02 refused: 32 dp above the strip, 16 below).
              marginTop:
                theme.space[state.kind === 'refused' || state.kind === 'offline' ? '4' : '7'],
            }}
          >
            <AppButton
              icon="signIn"
              label={t('auth.welcome.button')}
              accessibilityHint={t('auth.welcome.button.a11yHint')}
              onPress={onSignIn}
              loading={state.kind === 'busy'}
              disabled={state.kind === 'offline'}
              testID="welcome.signIn"
            />
            {/* Only the plain members-only line is small; a message that says what happened keeps its size. */}
            <AppText
              testID="welcome.line"
              role={line === t('auth.welcome.membersOnly') ? 'caption' : 'secondary'}
              style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}
            >
              {line}
            </AppText>
          </View>
        </View>
        <Pressable
          accessibilityRole="link"
          onPress={onHelp}
          style={{
            minHeight: tokens.size.touchMin,
            minWidth: tokens.size.touchMin,
            alignItems: 'center',
            justifyContent: 'center',
            alignSelf: 'center',
          }}
        >
          <AppText role="secondary" style={{ color: theme.colors.primary }}>
            {t('auth.welcome.help')}
          </AppText>
        </Pressable>
      </ScrollView>
    </View>
  );
}
