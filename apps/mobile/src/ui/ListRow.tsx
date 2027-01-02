// ListRow (05 §4.6): a whole-row press target whose one accessible name is its visible text, the title and
// then the supporting line (WCAG 2.5.3); `spokenTitle` only re-words the title's marks for the screen reader
// (05 §4.3: a time range). 56 dp with one line
// (layout.listRowOneLine, 07 §3.4) and 60 with two, as the boards draw them (issue 1418 list I), a leading node the screen reader
// skips (an icon tile, an avatar), a title that wraps to two lines and then ends in an ellipsis (07 §3.3:
// names and place labels; the full value stays in the name), and a chevron at the end. Press feedback is
// Paper's ripple (07 §3.8); disabled draws the whole content, the leading node and the chevron with it, at
// 38 % (07 §3.8), as Card does. Two forms the S11-Profile board draws (B26): `overline`, a field shown as a
// row (M44's Home), the label small and muted over the title and read first; `destructive`, an action that
// opens nothing (M15's Sign out), the title in the error colour and no chevron, unless the row opens a page and
// asks for it (M58's Delete my account).
import { tokens } from '@cousj/design-tokens';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { DISABLED, RIPPLE, hiddenFromAccessibility } from './state';

export interface ListRowProps {
  title: string;
  /** The title as a screen reader says it, when its marks read badly (05 §4.3: "between 07:30 and 08:30"). */
  spokenTitle?: string;
  supporting?: string;
  /** A small muted label over the title, read before it (a field shown as a row). */
  overline?: string;
  /** Decorative beside the title: an IconTile in its row size, or an Avatar. */
  leading?: ReactNode;
  /** The title in the error colour and, unless `chevron` asks for it, no chevron; the caller colours its leading icon to match. */
  destructive?: boolean;
  onPress: () => void;
  accessibilityHint?: string;
  disabled?: boolean;
  testID?: string;
  /** The chevron at the end: on by default, off on a destructive row; false on a row that opens no page. */
  chevron?: boolean;
  /** A hairline under the row, for a list drawn with dividers; 'inset' keeps 16 dp clear at both ends (M15, M64). */
  divider?: boolean | 'inset';
  /** The title in the primary colour: a row that is an action (M17's "Use my location"). */
  tint?: 'primary';
}

/** The hairline a board draws inside its page's padding, under a row. */
export function InsetDivider({ testID }: { testID: string }) {
  const theme = useAppTheme();
  return (
    <View
      {...hiddenFromAccessibility}
      testID={testID}
      style={{
        marginStart: theme.space['4'],
        marginEnd: theme.space['4'],
        height: 1,
        backgroundColor: theme.colors.chatBubbleTheirs,
      }}
    />
  );
}

export function ListRow({
  title,
  spokenTitle,
  supporting,
  overline,
  leading,
  destructive = false,
  onPress,
  accessibilityHint,
  disabled = false,
  testID = 'list-row',
  chevron = !destructive,
  divider = false,
  tint,
}: ListRowProps) {
  const theme = useAppTheme();
  const lines = [overline, title, supporting].filter((line) => line !== undefined);
  const spoken = [overline, spokenTitle ?? title, supporting].filter((line) => line !== undefined);
  const row = (
    <TouchableRipple
      onPress={onPress}
      disabled={disabled}
      rippleColor={withAlpha(theme.colors.onSurface, RIPPLE)}
      accessibilityRole="button"
      accessibilityLabel={spoken.join(', ')}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      testID={testID}
      style={{
        minHeight: tokens.layout.listRowOneLine + (lines.length === 1 ? 0 : theme.space['1']),
        minWidth: theme.size.touchMin,
        justifyContent: 'center',
        paddingVertical: theme.space['2'],
        paddingStart: theme.space['4'],
        paddingEnd: theme.space['4'],
        ...(divider === true
          ? { borderBottomWidth: 1, borderBottomColor: theme.colors.chatBubbleTheirs }
          : {}),
      }}
    >
      {/* A view even at opacity 1, so dimming never moves its text (dimmed-wrapper.test.tsx). */}
      <View
        testID={`${testID}-content`}
        collapsable={false}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['4'],
          opacity: disabled ? DISABLED : 1,
        }}
      >
        {leading === undefined ? null : <View {...hiddenFromAccessibility}>{leading}</View>}
        <View style={{ flex: 1 }}>
          {overline === undefined ? null : (
            <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
              {overline}
            </AppText>
          )}
          <AppText
            role="body"
            numberOfLines={2}
            style={{
              color: destructive ? theme.colors.error : theme.colors[tint ?? 'onSurface'],
            }}
          >
            {title}
          </AppText>
          {supporting === undefined ? null : (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {supporting}
            </AppText>
          )}
        </View>
        {!chevron ? null : <AppIcon name="chevron.next" />}
      </View>
    </TouchableRipple>
  );
  if (divider !== 'inset') return row;
  // Under the row, not in it: the ripple takes one child, and the press target keeps the full width.
  return (
    <>
      {row}
      <InsetDivider testID={`${testID}-divider`} />
    </>
  );
}
