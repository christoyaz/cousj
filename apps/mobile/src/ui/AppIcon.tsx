// AppIcon: an icon by its semantic name (07 §4), drawn with Material Design Icons through @expo/vector-icons,
// the set Paper's icon props use. Sizes 18, 24 (the default) and 32, and the StatusStrip's 16 and 20 (07 §5.9,
// tokens v1.13); onSurfaceVariant unless a theme colour is named; mirrored in a right-to-left layout where
// 07 §4 says so. Beside a text label it is hidden from the screen reader; alone, it is an image with the
// label it is given.
import { icons, type AppIconName } from '@cousj/design-tokens/icons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { I18nManager } from 'react-native';
import { useAppTheme, type AppTheme } from '../theme/theme';
import { hiddenIf } from './state';

/** A theme colour that is one colour (not the elevation tones). */
export type IconColour = {
  [K in keyof AppTheme['colors']]: AppTheme['colors'][K] extends string ? K : never;
}[keyof AppTheme['colors']];

const SIZE = {
  sm: 'iconSm',
  md: 'iconMd',
  lg: 'iconLg',
  strip: 'iconStrip',
  stripLarge: 'iconStripLarge',
  mark: 'iconTileRow', // 44 dp: the check of the published page (M21)
} as const;

export interface AppIconProps {
  name: AppIconName;
  size?: keyof typeof SIZE;
  color?: IconColour;
  /** The selected glyph (the tab bar), where the name has one. */
  selected?: boolean;
  /** Only for an icon with no text beside it; otherwise the icon is decorative. */
  accessibilityLabel?: string;
  testID?: string;
}

export function AppIcon({
  name,
  size = 'md',
  color = 'onSurfaceVariant',
  selected = false,
  accessibilityLabel,
  testID,
}: AppIconProps) {
  const theme = useAppTheme();
  const spec = icons[name];
  const glyph = selected && 'mdiSelected' in spec ? spec.mdiSelected : spec.mdi;
  const decorative = accessibilityLabel === undefined;
  return (
    <MaterialCommunityIcons
      name={glyph}
      size={theme.size[SIZE[size]]}
      color={theme.colors[color]}
      style={spec.mirrorInRtl && I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}
      testID={testID}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={accessibilityLabel}
      {...hiddenIf(decorative)}
    />
  );
}
