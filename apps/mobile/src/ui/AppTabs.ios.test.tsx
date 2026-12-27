// AppTabs on iOS (ADR 0011; 05 §3.3, 07 §5.7 and §5.12, S0-62): expo-router's NativeTabs, iOS 26's glass
// tab bar. Jest cannot find its tabs by role or name (the bar is native: only host components render), so
// this reads the host props the bar is drawn from; the role and name proof is the simulator video and a
// Maestro flow (ADR 0011).
import { tokens } from '@cousj/design-tokens';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { processColor, View } from 'react-native';
import { TestRootLayout } from '../test/TestRootLayout';
import { AppTabs } from './AppTabs';
import { TABS, tabGlyphs } from './tab-spec';

interface HostNode {
  type: string;
  props: Record<string, unknown>;
  children: (HostNode | string)[] | null;
}

interface TabHost {
  title: unknown;
  testID: unknown;
  badgeValue: unknown;
  accessibilityLabel: unknown;
  badgeColour: { normal: unknown; selected: unknown };
  icon: unknown;
  selectedIcon: unknown;
}

/** Each native tab screen of the bar, with the props its item is drawn from. */
function nativeTabs(): TabHost[] {
  const found: TabHost[] = [];
  const visit = (node: HostNode | HostNode[] | string | null): void => {
    if (node === null || typeof node === 'string') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (node.type === 'RNSTabsScreenIOS') {
      const stacked = (
        node.props.standardAppearance as { stacked?: Record<string, Record<string, unknown>> }
      ).stacked;
      found.push({
        title: node.props.title,
        testID: node.props.tabBarItemTestID,
        badgeValue: node.props.badgeValue,
        accessibilityLabel: node.props.tabBarItemAccessibilityLabel,
        icon: node.props.iconImageSource,
        selectedIcon: node.props.selectedIconImageSource,
        badgeColour: {
          normal: stacked?.normal?.tabBarItemBadgeBackgroundColor,
          selected: stacked?.selected?.tabBarItemBadgeBackgroundColor,
        },
      });
    }
    (node.children ?? []).forEach(visit);
  };
  visit(screen.toJSON());
  return found;
}

/** A glyph's image, as the vector-icon library makes one: when it is ready is the test's to say. */
const waiting = new Map<string, () => void>();

/** Lets the images of these glyphs become ready. */
async function ready(glyphs: string[]): Promise<void> {
  await act(async () => {
    for (const glyph of glyphs) waiting.get(glyph)?.();
    await Promise.resolve();
  });
}

const OUTLINE = TABS.map((tab) => tabGlyphs(tab).outline);
const FILLED = TABS.map((tab) => tabGlyphs(tab).filled);
const image = (glyph: string) => ({ uri: `glyph:${glyph}`, width: 24, height: 24, scale: 1 });

describe('AppTabs on iOS: the native glass tab bar (07 §5.12)', () => {
  beforeEach(async () => {
    waiting.clear();
    jest.spyOn(MaterialCommunityIcons, 'getImageSource').mockImplementation(
      (glyph) =>
        new Promise((resolve) => {
          waiting.set(String(glyph), () => resolve(image(String(glyph))));
        }),
    );
    const page = () => <View />;
    const rendered = renderRouter(
      {
        _layout: TestRootLayout,
        '(tabs)/_layout': () => <AppTabs counts={{ trips: 0, requests: 2, chats: 12 }} />,
        '(tabs)/index': page,
        '(tabs)/trips': page,
        '(tabs)/requests': page,
        '(tabs)/chats': page,
        '(tabs)/profile': page,
      },
      { initialUrl: '/' },
    );
    await Promise.resolve(rendered);
  });

  it('has the five tabs with their labels, in order', () => {
    expect(nativeTabs().map((tab) => tab.title)).toEqual([
      'Home',
      'Trips',
      'Requests',
      'Chats',
      'Profile',
    ]);
  });

  it('shows the count, "9+" above 9 and nothing at 0', () => {
    expect(nativeTabs().map((tab) => tab.badgeValue)).toEqual([
      undefined,
      undefined,
      '2',
      '9+',
      undefined,
    ]);
  });

  it('gives each tab the test ID of 05 §4.8', () => {
    expect(nativeTabs().map((tab) => tab.testID)).toEqual([
      'tabs.home',
      'tabs.trips',
      'tabs.requests',
      'tabs.chats',
      'tabs.profile',
    ]);
  });

  it('reads each tab once, with its count', () => {
    expect(nativeTabs().map((tab) => tab.accessibilityLabel)).toEqual([
      'Home',
      'Trips',
      'Requests, 2 to answer',
      'Chats, 12 unread',
      'Profile',
    ]);
  });

  it('paints the badge error red, selected or not, never Apple’s own red', () => {
    const red = processColor(tokens.color.sys.error);
    for (const tab of nativeTabs().filter((each) => each.badgeValue !== undefined)) {
      expect(tab.badgeColour).toEqual({ normal: red, selected: red });
    }
  });

  // Issue #74: react-native-screens throws, and the app closes, when a tab has a selected icon and no
  // plain one. The library loads each image on its own, so either may be ready first.
  it('gives a tab no icon while only its selected image is ready', async () => {
    await ready(FILLED);
    for (const tab of nativeTabs()) {
      expect(tab.icon).toBeUndefined();
      expect(tab.selectedIcon).toBeUndefined();
    }
  });

  it('gives every tab both icons once all the images are ready', async () => {
    await ready(FILLED);
    await ready(OUTLINE);
    expect(nativeTabs().map((tab) => [tab.icon, tab.selectedIcon])).toEqual(
      TABS.map((tab) => [
        expect.objectContaining(image(tabGlyphs(tab).outline)) as unknown,
        expect.objectContaining(image(tabGlyphs(tab).filled)) as unknown,
      ]),
    );
  });
});
