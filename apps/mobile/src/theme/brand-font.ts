// The brand font (07 §3.3, S-UI-1): Inter ExtraBold 800, the one font file in the app, for the brand headlines
// only. The file travels in the JavaScript bundle and expo-font (already in the build, as part of expo) loads it
// at start-up. Until it has loaded, or if it cannot, a headline is drawn in the phone's own font at weight 800:
// nothing waits for it and no text is hidden. Once loaded the weight is the file's own, so it is named 'normal':
// a second bold on top would be faked by Android.
import { tokens } from '@cousj/design-tokens';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { useFonts } from 'expo-font';
import type { TextStyle } from 'react-native';

export const BRAND_FONT = 'Inter_800ExtraBold';
const FILES = { [BRAND_FONT]: Inter_800ExtraBold };

/** Asks for the font; the root layout calls it so the file loads before the first headline. */
export function useBrandFont(): boolean {
  const [loaded] = useFonts(FILES);
  return loaded;
}

export function useBrandStyle(kind: keyof typeof tokens.font.brand): TextStyle {
  const loaded = useBrandFont();
  const style: TextStyle = tokens.font.brand[kind];
  return loaded ? { ...style, fontFamily: BRAND_FONT, fontWeight: 'normal' } : style;
}
