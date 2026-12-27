// AppTabs on iOS (ADR 0011; 05 §3.3, 07 §5.7 and §5.12, S0-62): expo-router's NativeTabs, the only way to
// draw iOS 26's floating Liquid Glass tab bar in SDK 57 (its entry point is `unstable-`, ADR 0011). The
// active tab is tinted navy (primary); the MDI glyphs of 07 §4 are drawn as images, outline and filled.
// Apple's own badge red (#FF383C) fails with white, so the bar's badgeBackgroundColor is `error`; in
// expo-router 57.0.30 it reaches the normal, focused and selected states alike, so a selected tab keeps it
// with no per-badge colour (the test reads both states). The badge's size and font are the
// system's. The tab is read once, with its count. Same table as Android: TabSpec.
// The images are loaded here, all of them before any tab gets one (issue #74): expo-router awaits a
// VectorIcon's two images apart, and react-native-screens closes the app when the selected one is first.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ImageSourcePropType } from 'react-native';
import { useAppTheme } from '../theme/theme';
import {
  TABS,
  badgeText,
  tabAccessibilityLabel,
  tabCount,
  tabGlyphs,
  tabTestID,
  type AppTabsProps,
} from './tab-spec';

/** The image of every tab glyph, outline and filled, or nothing until all of them are ready. */
function useGlyphImages(): ReadonlyMap<string, ImageSourcePropType> | undefined {
  const [images, setImages] = useState<ReadonlyMap<string, ImageSourcePropType>>();
  useEffect(() => {
    const glyphs = TABS.flatMap((tab) => Object.values(tabGlyphs(tab)));
    const load = async () => {
      const loaded = new Map<string, ImageSourcePropType>();
      await Promise.all(
        glyphs.map(async (glyph) => {
          const image = await MaterialCommunityIcons.getImageSource(glyph, 24, 'white');
          if (image !== null) loaded.set(glyph, image);
        }),
      );
      setImages(loaded);
    };
    // A bar whose images cannot be made keeps its labels.
    load().catch(() => undefined);
  }, []);
  return images;
}

export function AppTabs({ counts }: AppTabsProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const red = theme.colors.error;
  const images = useGlyphImages();
  return (
    <NativeTabs
      tintColor={theme.colors.primary}
      iconColor={{ default: theme.colors.onSurfaceVariant, selected: theme.colors.primary }}
      badgeBackgroundColor={red}
    >
      {TABS.map((tab) => {
        const count = tabCount(tab.name, counts);
        const badge = badgeText(count, t);
        const glyphs = tabGlyphs(tab);
        const outline = images?.get(glyphs.outline);
        const filled = images?.get(glyphs.filled);
        return (
          <NativeTabs.Trigger
            key={tab.name}
            name={tab.name}
            testID={tabTestID(tab)}
            accessibilityLabel={tabAccessibilityLabel(tab, count, t)}
          >
            <NativeTabs.Trigger.Label>{t(tab.label)}</NativeTabs.Trigger.Label>
            {outline === undefined || filled === undefined ? null : (
              <NativeTabs.Trigger.Icon src={{ default: outline, selected: filled }} />
            )}
            {badge === undefined ? null : (
              <NativeTabs.Trigger.Badge>{badge}</NativeTabs.Trigger.Badge>
            )}
          </NativeTabs.Trigger>
        );
      })}
    </NativeTabs>
  );
}
