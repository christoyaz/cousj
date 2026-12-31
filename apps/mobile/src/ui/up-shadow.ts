// The upward shadow of a slab that stands at the bottom: Home's "Where to?" block and the sheet over a map.
import { tokens } from '@cousj/design-tokens';
import type { ViewStyle } from 'react-native';

/** 07 §3.6's level 3 shadow turned upwards: the card rises from the tab bar. */
export const UP_SHADOW: ViewStyle['boxShadow'] = [
  {
    offsetX: tokens.elevation['3'].offsetX,
    offsetY: -tokens.elevation['3'].offsetY,
    blurRadius: tokens.elevation['3'].blur,
    spreadDistance: tokens.elevation['3'].spread,
    color: tokens.elevation['3'].color,
  },
];
