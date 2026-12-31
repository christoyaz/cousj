// ActionBar (07 §5.1): the bar at the bottom of a screen, with one primary lg button and at most one
// low-emphasis action under it, a soft-filled pill (the secondary md button: secondaryContainer fill,
// onSecondaryContainer ink, at least 48 dp high) centred under the primary, as the student chose on Thu 12
// Nov 2026 after the actionbar-pill mockup ("Soft pill"), in place of a text button. This is the form without
// a map: the white slab of S0-66 (surface, a 1 dp outlineVariant line along its top, no shadow), which the
// student chose for the forms as well on Wed 11 Nov 2026, in place of 07's elevation.level2 bar. Its white
// runs down over the bottom inset (the gesture area or the home indicator): 12 + the 56 dp button + 12 + the
// inset. The map form, pinned under AppBottomSheet, is B27's. M29's bar (S0-108, the S8-Accept board) has
// an outlined action at the start, beside the primary, which is a little wider (5 to 7, as drawn).
// A word never breaks inside: at 320 dp and 200 % text the two labels broke ("Decl / ine", "Accep / t";
// device run of b33-answer-screen, Tue 1 Dec 2026), so the two buttons stack, full width each and in the
// same order, when they do not fit side by side. TripCard's way (S0-63): from STACK_AT the bar always
// stacks, a text size and not a layout event, so the first frame is already right; below it, hidden copies
// of the two labels, laid out at the side-by-side width, tell whether either would take a second line (a
// narrow screen, a longer translation). The copies keep that width, so the two layouts never alternate.
import { tokens } from '@cousj/design-tokens';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { useState } from 'react';
import {
  View,
  useWindowDimensions,
  type NativeSyntheticEvent,
  type TextLayoutEventData,
  type ViewStyle,
} from 'react-native';
import { useAppTheme } from '../theme/theme';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { hiddenFromAccessibility } from './state';
import { useBottomInset } from './useBottomInset';

// From this text size two actions always stack: TripCard's driver row stacks from the same size (S0-65).
const STACK_AT = 1.6;
const START_FLEX = 5;
const PRIMARY_FLEX = 7;

export interface BarAction {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  icon?: AppIconName;
}

/**
 * The main action, the bar's one lg button: an icon beside its label, and the outlined `tertiary` look
 * where a board draws it (M26's "Withdraw request", S6-Detail · 5; 07 §5.1's dated note of Sat 28 Nov 2026).
 */
export interface PrimaryBarAction extends BarAction {
  icon?: AppIconName;
  variant?: 'primary' | 'tertiary';
}

export interface ActionBarProps {
  /** The one main action, drawn as the primary lg button. */
  primary: PrimaryBarAction;
  /** At most one low-emphasis action, drawn as a soft md pill (the secondary button) under the primary. */
  text?: BarAction;
  /** An outlined action beside the primary, at its start (Decline beside Accept). */
  start?: BarAction;
  testID?: string;
}

export function ActionBar({ primary, text, start, testID = 'action-bar' }: ActionBarProps) {
  const theme = useAppTheme();
  const foot = useBottomInset();
  const { fontScale } = useWindowDimensions();
  // Whether each label's hidden copy took more than one line at its side-by-side width.
  const [wraps, setWraps] = useState({ start: false, primary: false });
  const onMeasure =
    (which: 'start' | 'primary') => (event: NativeSyntheticEvent<TextLayoutEventData>) => {
      const wrapped = event.nativeEvent.lines.length > 1;
      setWraps((was) => (was[which] === wrapped ? was : { ...was, [which]: wrapped }));
    };
  const large = fontScale >= STACK_AT;
  const stacked = large || wraps.start || wraps.primary;
  // The space a button keeps beside its label: its padding, its outline and its icon or spinner.
  const glyph = (action: BarAction) =>
    action.loading === true
      ? theme.space['4'] // the 16 dp spinner (07 §5.1)
      : action.icon !== undefined
        ? theme.size.iconSm
        : undefined;
  const measureSlot = (
    which: 'start' | 'primary',
    action: BarAction,
    flex: number,
    outline: number,
  ) => {
    const leading = glyph(action);
    return (
      <View
        style={{
          flex,
          flexDirection: 'row',
          gap: theme.space['2'],
          paddingHorizontal: theme.space['6'] + outline,
        }}
      >
        {leading === undefined ? null : <View style={{ width: leading }} />}
        <AppText
          testID={`${testID}-${which}-measure`}
          role="buttonLarge"
          onTextLayout={onMeasure(which)}
          style={{ flexShrink: 1 }}
        >
          {action.label}
        </AppText>
      </View>
    );
  };
  const slot = (flex: number): ViewStyle => (stacked ? { alignSelf: 'stretch' } : { flex });
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: theme.colors.surface,
        borderTopWidth: 1,
        borderTopColor: theme.colors.outlineVariant,
        paddingTop: theme.space['3'],
        paddingBottom: theme.space['3'] + foot,
        paddingHorizontal: tokens.layout.gutter,
        gap: theme.space['2'],
      }}
    >
      {start === undefined ? (
        <AppButton size="lg" testID={`${testID}-primary`} {...primary} />
      ) : (
        <View
          testID={`${testID}-row`}
          style={{
            flexDirection: stacked ? 'column' : 'row',
            gap: stacked ? theme.space['2'] : theme.space['3'],
          }}
        >
          {large ? null : (
            <View
              testID={`${testID}-measure`}
              pointerEvents="none"
              {...hiddenFromAccessibility}
              style={{
                position: 'absolute',
                top: 0,
                start: 0,
                end: 0,
                opacity: 0,
                flexDirection: 'row',
                gap: theme.space['3'],
              }}
            >
              {measureSlot('start', start, START_FLEX, 1)}
              {measureSlot(
                'primary',
                primary,
                PRIMARY_FLEX,
                primary.variant === 'tertiary' ? 1 : 0,
              )}
            </View>
          )}
          <View testID={`${testID}-start-slot`} style={slot(START_FLEX)}>
            <AppButton size="lg" variant="tertiary" testID={`${testID}-start`} {...start} />
          </View>
          <View testID={`${testID}-primary-slot`} style={slot(PRIMARY_FLEX)}>
            <AppButton size="lg" testID={`${testID}-primary`} {...primary} />
          </View>
        </View>
      )}
      {text === undefined ? null : (
        <View testID={`${testID}-text-row`} style={{ alignSelf: 'center' }}>
          <AppButton variant="secondary" size="md" testID={`${testID}-text`} {...text} />
        </View>
      )}
    </View>
  );
}
