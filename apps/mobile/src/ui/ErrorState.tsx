// ErrorState (07 §5.11 "Transient → retry", S0-70 E1, S0-71; 05 §4.1 S-ERR): a load that failed, in two
// forms. With nothing loaded yet, the EmptyState form: the alert tile in navy, the caller's line ("Something
// went wrong. Your trips didn't load."), an outlined "Try again" with the refresh icon, busy while the retry
// runs, and "Get help" as a text button at the bottom, the same place on every error (WCAG 3.2.6). "Get
// help" opens M67, so every caller passes onHelp (B26; 05 §4.1's note of Fri 27 Nov 2026). The state
// fills the height it is given, so "Get help" sits at its end. With data loaded earlier (`loaded`), the
// data stays and this is the acting error StatusStrip above it: "Couldn't refresh." with "Try again" at its
// end, the whole strip the button, no "Get help"; while the retry runs the strip is busy and disabled.
// The strip says itself; the full form is an assertive live region on Android and announced on iOS.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppButton } from './AppButton';
import { StateForm } from './EmptyState';
import { StatusStrip } from './StatusStrip';
import { useAnnounce } from './useAnnounce';

interface ErrorBase {
  /** Runs the load again. */
  onRetry: () => void;
  testID?: string;
}

/** Nothing loaded: the caller's line, and its help if it has one. Loaded earlier: the strip alone. */
export type ErrorStateProps = ErrorBase &
  (
    | {
        loaded?: false;
        /** The mapped message, already translated. */
        text: string;
        /** Opens the help (M67): "Get help" is on every error with nothing loaded. */
        onHelp: () => void;
        /** True while the retry runs: "Try again" is busy and disabled. */
        retrying?: boolean;
      }
    | {
        loaded: true;
        text?: undefined;
        onHelp?: undefined;
        /** `false` on Home, whose strips have no bottom line (S0-87, S0-88). */
        line?: boolean;
        /** True while the retry runs: the strip is busy and disabled, and looks the same. */
        retrying?: boolean;
      }
  );

export function ErrorState(props: ErrorStateProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { onRetry, retrying = false, testID = 'error-state' } = props;
  // The strip says itself; the full form is said here.
  useAnnounce(props.loaded === true ? null : props.text, { interrupt: true });
  if (props.loaded === true) {
    return (
      <StatusStrip
        kind="error"
        line={props.line}
        text={t('states.refreshFailed')}
        action="retry"
        onPress={onRetry}
        busy={retrying}
        testID={testID}
      />
    );
  }
  const { text, onHelp } = props;
  return (
    <View
      testID={testID}
      style={{ flexGrow: 1, justifyContent: 'space-between', gap: theme.space['4'] }}
    >
      <StateForm icon="status.error" text={text} live="assertive" testID={`${testID}-form`}>
        <AppButton
          variant="tertiary"
          icon="refresh"
          label={t('common.tryAgain')}
          onPress={onRetry}
          loading={retrying}
          testID={`${testID}-retry`}
        />
      </StateForm>
      <View testID={`${testID}-foot`} style={{ alignItems: 'center' }}>
        <AppButton
          variant="text"
          label={t('common.getHelp')}
          onPress={onHelp}
          testID={`${testID}-help`}
        />
      </View>
    </View>
  );
}
