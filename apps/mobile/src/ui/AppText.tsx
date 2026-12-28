// AppText: Paper's Text with a role of font.role instead of a size (07 §3.3, §14). It applies the role's style
// for the platform, the iOS dynamicTypeRamp, so Dynamic Type grows each text as Apple grows its text style,
// and tabular figures for the trip time; OS font scaling stays on. Nothing else sets a font size.
import { tokens } from '@cousj/design-tokens';
import type { ComponentProps } from 'react';
import { Platform, type StyleProp, type TextStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { platformFace } from '../theme/android-medium';

export type TextRole = keyof typeof tokens.font.role;

/** The roles a screen reader announces as headers: the screen titles and the section titles. */
const HEADERS: ReadonlySet<TextRole> = new Set(['screenTitle', 'screenTitleLarge', 'sectionTitle']);

/** What only the role sets; a caller's style keeps the rest (colour, alignment, margins). */
type Typography = 'fontSize' | 'lineHeight' | 'fontWeight' | 'fontFamily' | 'letterSpacing';

/** The style of a role on one platform, without the iOS ramp, which is a Text prop. */
export function textStyle(role: TextRole, os: 'ios' | 'android'): TextStyle {
  const style: Record<string, unknown> = { ...tokens.font.role[role][os] };
  delete style['dynamicTypeRamp'];
  // The tokens are read-only; React Native's style type takes a mutable list of figures.
  if (Array.isArray(style['fontVariant']))
    style['fontVariant'] = [...(style['fontVariant'] as unknown[])];
  return platformFace(style, os);
}

// `role` is the text role here (07 §3.3), so Text's ARIA `role` prop is left out; accessibilityRole stays.
// `allowFontScaling` is left out too: no caller turns OS font scaling off (07 §3.3). A cap stays possible
// (maxFontSizeMultiplier, for the capped places §3.3 lists).
export type AppTextProps = Omit<
  ComponentProps<typeof Text>,
  'variant' | 'style' | 'role' | 'allowFontScaling'
> & {
  role: TextRole;
  style?: StyleProp<Omit<TextStyle, Typography>>;
};

export function AppText({ role, style, ...props }: AppTextProps) {
  const ios = Platform.OS === 'ios';
  return (
    <Text
      accessibilityRole={HEADERS.has(role) ? 'header' : undefined}
      dynamicTypeRamp={ios ? tokens.font.role[role].ios.dynamicTypeRamp : undefined}
      {...props}
      // After the caller's props, so a value forced past the type cannot turn OS font scaling off.
      allowFontScaling
      // The role's typography comes last, so no caller's style can change the size.
      style={[style, textStyle(role, ios ? 'ios' : 'android')]}
    />
  );
}
