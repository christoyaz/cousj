// EmptyState (07 §5.11, S0-59; 05 §4.1 S-EMPTY): no art and no title. Centred, top to bottom: the 48 dp
// IconTile holding the screen's tab glyph or a semantic glyph (decorative, so not read), one line in the
// body role, ink, centred, at most 280 dp wide, then the actions: one primary (filled) and at most one
// secondary (outlined, as the S2-Welcome board draws "Offer a ride"), 48 dp buttons side by side, 12 dp
// apart, wrapping when they do not fit. No action for the Inbox (M43) and for an empty segment inside a
// screen that has content. 16 dp between the tile, the line and the actions, as the board draws them. The
// same component full screen or inside a sheet over a map: the caller places it and passes its line,
// already translated, and the line's spoken form when the copy has one (M23's "between 07:30 and 08:30").
// StateForm is the tile and the line alone, which ErrorState fills with its own action.
import type { AppIconName } from '@cousj/design-tokens/icons';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { IconTile } from './IconTile';

const LINE_MAX = 280; // the line's largest width, 280 dp (07 §5.11)

/** One action of a state: its label, already translated, and what a press does. */
export interface StateAction {
  label: string;
  onPress: () => void;
}

interface StateFormProps {
  icon: AppIconName;
  text: string;
  /** Set when the line must be said as it appears: a failure, or an answer the member waits for. */
  live?: 'assertive' | 'polite';
  /** The line as a screen reader says it, when it differs from its words. */
  textA11y?: string;
  testID: string;
  /** The actions, under the line. */
  children?: ReactNode;
}

/**
 * The form 07 §5.11's states share: the icon tile, the one line, then the actions. Not for screens: it is
 * the shared form of EmptyState, ErrorState and PermissionState only, and stays out of the barrel.
 */
export function StateForm({ icon, text, textA11y, live, testID, children }: StateFormProps) {
  const theme = useAppTheme();
  return (
    <View testID={testID} style={{ alignItems: 'center', gap: theme.space['4'] }}>
      <IconTile name={icon} testID={`${testID}-tile`} />
      <AppText
        role="body"
        accessibilityLabel={textA11y}
        accessibilityLiveRegion={live}
        style={{ color: theme.colors.onSurface, textAlign: 'center', maxWidth: LINE_MAX }}
      >
        {text}
      </AppText>
      {children}
    </View>
  );
}

interface EmptyBase {
  /** The tile's glyph: the screen's tab glyph or a semantic glyph of 07 §4. */
  icon: AppIconName;
  /** The one line, one or two sentences, already translated. */
  text: string;
  /** The line as a screen reader says it, when the copy has a spoken form. */
  textA11y?: string;
  /** For an answer the member waits for (M23's none found): Android says the line as it appears. */
  announce?: boolean;
  testID?: string;
}

/** One primary action and at most one secondary, or none (the Inbox, M43). */
export type EmptyStateProps = EmptyBase &
  (
    | { primary: StateAction; secondary?: StateAction }
    | { primary?: undefined; secondary?: undefined }
  );

export function EmptyState({
  icon,
  text,
  textA11y,
  primary,
  secondary,
  announce = false,
  testID = 'empty-state',
}: EmptyStateProps) {
  const theme = useAppTheme();
  return (
    <StateForm
      icon={icon}
      text={text}
      textA11y={textA11y}
      live={announce ? 'polite' : undefined}
      testID={testID}
    >
      {primary === undefined ? null : (
        <View
          testID={`${testID}-actions`}
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: theme.space['3'],
          }}
        >
          <AppButton label={primary.label} onPress={primary.onPress} testID={`${testID}-primary`} />
          {secondary === undefined ? null : (
            <AppButton
              variant="tertiary"
              label={secondary.label}
              onPress={secondary.onPress}
              testID={`${testID}-secondary`}
            />
          )}
        </View>
      )}
    </StateForm>
  );
}
