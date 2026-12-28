// Weight 500 on Android (07 §3.3; issue 1418, system-1): a bare fontWeight '500' is drawn regular on the
// phone, so the medium face is named by its family (tokens.json's reactNativeMedium, which the built tokens do
// not carry; android-medium.test.ts keeps the two equal) with the weight 'normal', since the family is the
// weight. iOS keeps its numbers.
import type { TextStyle } from 'react-native';

export const ANDROID_MEDIUM_FAMILY = 'sans-serif-medium';

/** A token text style as the platform draws it: on Android its 500 becomes the medium family. */
export function platformFace<T extends { fontWeight?: TextStyle['fontWeight'] }>(
  style: T,
  os: 'ios' | 'android',
): T & { fontFamily?: string } {
  if (os !== 'android' || style.fontWeight !== '500') return style;
  return { ...style, fontFamily: ANDROID_MEDIUM_FAMILY, fontWeight: 'normal' };
}
