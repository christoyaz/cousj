// AppTabs on Android, and anywhere without its own file (ADR 0011; 05 §3.3, 07 §5.7 and §5.12, S0-62):
// expo-router's JS tabs with Paper's BottomNavigation.Bar as the bar, the Material navigation bar of 07
// §5.12: 80 dp, the 64 × 32 indicator in secondaryContainer with the filled glyph in onSecondaryContainer,
// outline glyphs and labels in onSurfaceVariant, the tonal elevation.level2 with no shadow, labels always
// shown and capped at 1.5×. The label is ours (TabLabel): Paper's wraps, and at 200 % "Requests" broke onto a
// second line under the bar; ours stays on one line and shrinks to fit its slot's width, never its 16 dp
// height. Paper's own Badge sets its number at 8 sp, so getBadge is left out and the red CountBadge (16 dp,
// the chip role) is drawn in the icon; the tab says its count, so the badge is silent.
// Deleting AppTabs.ios.tsx makes this bar the iPhone's too.
import { Tabs } from 'expo-router/js-tabs';
import { CommonActions } from 'expo-router/react-navigation';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { BottomNavigation } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { CountBadge } from './CountBadge';
import { hiddenIf } from './state';
import {
  TABS,
  tabAccessibilityLabel,
  tabCount,
  tabSpec,
  tabTestID,
  type AppTabsProps,
  type TabSpec,
} from './tab-spec';

/** The labels' text-size cap (07 §3.3: the tab labels stop at 1.5×). */
export const TAB_LABEL_CAP = 1.5;

function TabIcon({ tab, focused, count }: { tab: TabSpec; focused: boolean; count: number }) {
  const theme = useAppTheme();
  return (
    <View>
      <AppIcon
        name={tab.icon}
        selected={focused}
        color={focused ? 'onSecondaryContainer' : 'onSurfaceVariant'}
      />
      <View style={{ position: 'absolute', top: -theme.space['1'], start: theme.space['3'] }}>
        <CountBadge count={count} maxScale={1.2} testID={`${tabTestID(tab)}.badge`} />
      </View>
    </View>
  );
}

/**
 * A label on one line, shrunk to fit its slot when the capped text is still too wide (Requests at 200 %).
 * It sits out of the flow: Paper's 16 dp labelContainer would measure it at most 16 dp high, and Android's
 * adjustsFontSizeToFit, which scales the font but not the 24 dp capped line height, would then drop the font
 * to its 4 dp floor. Absolute with start and end 0, it takes the slot's width and a free height, and grows
 * down into the bar's bottom padding.
 */
function TabLabel({ text, color }: { text: string; color: string }) {
  return (
    <AppText
      role="tabLabel"
      numberOfLines={1}
      adjustsFontSizeToFit
      maxFontSizeMultiplier={TAB_LABEL_CAP}
      style={{ position: 'absolute', top: 0, start: 0, end: 0, color, textAlign: 'center' }}
    >
      {text}
    </AppText>
  );
}

export function AppTabs({ counts, behindSheet = false }: AppTabsProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={({ navigation, state, insets }) => (
        <View {...hiddenIf(behindSheet)}>
          <BottomNavigation.Bar
            navigationState={state}
            safeAreaInsets={insets}
            labeled
            style={{ backgroundColor: theme.colors.elevation.level2 }}
            activeIndicatorStyle={{ backgroundColor: theme.colors.secondaryContainer }}
            activeColor={theme.colors.onSecondaryContainer}
            inactiveColor={theme.colors.onSurfaceVariant}
            renderLabel={({ route, color }) => (
              <TabLabel text={t(tabSpec(route.name).label)} color={color} />
            )}
            getAccessibilityLabel={({ route }) => {
              const tab = tabSpec(route.name);
              return tabAccessibilityLabel(tab, tabCount(tab.name, counts), t);
            }}
            getTestID={({ route }) => tabTestID(tabSpec(route.name))}
            renderIcon={({ route, focused }) => {
              const tab = tabSpec(route.name);
              return <TabIcon tab={tab} focused={focused} count={tabCount(tab.name, counts)} />;
            }}
            onTabPress={(press) => {
              const { route } = press;
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (event.defaultPrevented) {
                press.preventDefault();
              } else {
                navigation.dispatch({
                  ...CommonActions.navigate(route.name, route.params),
                  target: state.key,
                });
              }
            }}
          />
        </View>
      )}
    >
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} />
      ))}
    </Tabs>
  );
}
