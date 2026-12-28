// TabSpec (05 §3.3, 07 §5.7 and §5.12, S0-62; ADR 0011): the five tabs in their order, one table that both
// tab bars are drawn from (AppTabs.tsx on Android, AppTabs.ios.tsx on iOS), so the two cannot drift: the
// route, the label's key, the 07 §4 glyph (outline, filled when selected) and the badge's spoken form.
// Only Trips, Requests and Chats carry a count; the badge shows nothing at 0 and "9+" above 9, and the tab
// is read once with its real count ("Requests, 2 to answer"), so the badge itself stays silent.
import type { AppIconName } from '@cousj/design-tokens/icons';
import { icons } from '@cousj/design-tokens/icons';
import { tk } from '@cousj/i18n';
import type { TFunction } from 'i18next';
import { COUNT_MAX } from './CountBadge';

/** The tabs that carry a count (05 §3.3). */
export type BadgedTab = 'trips' | 'requests' | 'chats';
export type TabCounts = Record<BadgedTab, number>;
export type TabName = 'index' | BadgedTab | 'profile';
/** The tab glyphs of 07 §4, each with an outline and a filled form. */
export type TabIcon = Extract<AppIconName, `tab.${string}`>;

/** What both tab bars take (AppTabs.tsx, AppTabs.ios.tsx). */
export interface AppTabsProps {
  /** The counts of Trips, Requests and Chats. */
  counts: TabCounts;
  /** A mandatory sheet is up over the tabs: TalkBack must not reach the bar behind it. */
  behindSheet?: boolean;
}

export interface TabSpec {
  /** The route's name under `(app)/(tabs)` (05 §3.2). */
  name: TabName;
  /** 05 §4.8's `<screen>.<element>` form, by the tab's name and not its route file; the phone flows tap it. */
  testID: string;
  icon: TabIcon;
  /** The label's key. */
  label: string;
  /** The key that reads the tab with its count, for a tab that carries one. */
  badgeLabel?: string;
}

export const TABS: readonly TabSpec[] = [
  { name: 'index', testID: 'tabs.home', icon: 'tab.home', label: tk('tabs.home') },
  {
    name: 'trips',
    testID: 'tabs.trips',
    icon: 'tab.trips',
    label: tk('tabs.trips'),
    badgeLabel: tk('tabs.trips.badge.a11y'),
  },
  {
    name: 'requests',
    testID: 'tabs.requests',
    icon: 'tab.requests',
    label: tk('tabs.requests'),
    badgeLabel: tk('tabs.requests.badge.a11y'),
  },
  {
    name: 'chats',
    testID: 'tabs.chats',
    icon: 'tab.chats',
    label: tk('tabs.chats'),
    badgeLabel: tk('tabs.chats.badge.a11y'),
  },
  { name: 'profile', testID: 'tabs.profile', icon: 'tab.profile', label: tk('tabs.profile') },
];

/** No count yet: the counts come with the inbox and the lists (B25's later parts). */
export const NO_COUNTS: TabCounts = { trips: 0, requests: 0, chats: 0 };

/** The tab of a route name; any other name is a route file the table does not know. */
export function tabSpec(name: string): TabSpec {
  const tab = TABS.find((each) => each.name === name);
  if (tab === undefined) throw new Error(`No tab "${name}" in TabSpec (05 §3.3).`);
  return tab;
}

export function tabTestID(tab: TabSpec): string {
  return tab.testID;
}

/** The tab's count, 0 for a tab with no badge and never below 0. */
export function tabCount(name: TabName, counts: TabCounts): number {
  return name === 'trips' || name === 'requests' || name === 'chats'
    ? Math.max(0, counts[name])
    : 0;
}

/** The badge's text: nothing at 0, the number up to 9, then "9+" (07 §5.7, as CountBadge shows it). */
export function badgeText(count: number, t: TFunction): string | undefined {
  if (count <= 0) return undefined;
  return count > COUNT_MAX ? t('common.count.overflow', { max: COUNT_MAX }) : String(count);
}

/** The tab's accessible name: its label, with the real count when it has one (05 §3.3). */
export function tabAccessibilityLabel(tab: TabSpec, count: number, t: TFunction): string {
  return tab.badgeLabel === undefined || count <= 0 ? t(tab.label) : t(tab.badgeLabel, { count });
}

/** The MDI glyphs of 07 §4: outline when the tab is not selected, filled when it is. */
export function tabGlyphs(tab: TabSpec) {
  const spec = icons[tab.icon];
  return { outline: spec.mdi, filled: spec.mdiSelected };
}
