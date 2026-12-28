// Card (05 §4.6, 07 §5.5, §11.3): Paper's Card at elevation 1, white (not Paper's tonal level 1) at radius
// 16 (radius.md, set here: Paper's own is 3 × roundness), its content padded 16. With onPress the whole card
// is one button whose name, given by the caller, holds the visible text (WCAG 2.5.3); disabled draws the
// content at 38 % (07 §5.5's states). Press feedback is Paper's ripple (07 §3.8).
import { tokens } from '@cousj/design-tokens';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Card as PaperCard, TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { withAlpha } from './colour';
import { DISABLED, RIPPLE } from './state';

interface CardBase {
  children: ReactNode;
  disabled?: boolean;
  /** The pressable card's minimum height, 48 dp unless a row asks more (TripRow's 72). */
  minHeight?: number;
  /** Outlined: a 1 dp outlineVariant border and no shadow (Home's next ride box, S0-86). */
  outlined?: boolean;
  testID?: string;
}

/** A pressable card is named; a card without onPress is a plain group, its texts read one by one. */
export type CardProps = CardBase &
  (
    | {
        onPress: () => void;
        /** One name that holds every visible text of the card (WCAG 2.5.3). */
        accessibilityLabel: string;
        accessibilityHint?: string;
      }
    | { onPress?: undefined; accessibilityLabel?: undefined; accessibilityHint?: undefined }
  );

export function Card({
  children,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
  minHeight,
  outlined = false,
  testID = 'card',
}: CardProps) {
  const theme = useAppTheme();
  const radius = theme.radius.md;
  const content = (
    <View
      testID={`${testID}-content`}
      // A view even at opacity 1, so dimming never moves its children (dimmed-wrapper.test.tsx).
      collapsable={false}
      style={{ padding: tokens.layout.cardPadding, opacity: disabled ? DISABLED : 1 }}
    >
      {children}
    </View>
  );
  return (
    <PaperCard
      mode={outlined ? 'outlined' : 'elevated'}
      testID={testID}
      // White, as every card in 07 is drawn; Paper's elevated card takes elevation.level1 (src/ui/OVERRIDES.md).
      style={[
        { backgroundColor: theme.colors.surface, borderRadius: radius },
        outlined ? { borderColor: theme.colors.outlineVariant } : null,
      ]}
    >
      {onPress === undefined ? (
        content
      ) : (
        <TouchableRipple
          borderless
          onPress={onPress}
          disabled={disabled}
          rippleColor={withAlpha(theme.colors.onSurface, RIPPLE)}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ disabled }}
          style={{
            borderRadius: radius,
            minHeight: Math.max(minHeight ?? 0, theme.size.touchMin),
            minWidth: theme.size.touchMin,
          }}
        >
          {content}
        </TouchableRipple>
      )}
    </PaperCard>
  );
}
