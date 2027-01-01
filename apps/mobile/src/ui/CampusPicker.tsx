// CampusPicker (07 §5.2; 05 M22's campus step, S0-90; also M16's campus row): the "Where to?" list. An
// outlined search field ("Search a campus", the magnifier), then "Recent" (at most three, the most recent
// first, from get_my_recent_campuses()) and "All campuses" (every row it is given, by `sort`). The search
// is local, over `short_name`, `name`, `code` and `aliases`, whatever the case or the accents; while it
// holds text the matches show once, under "All campuses", or the line "No campus matches 'xyz'.". The
// whole list is one radio group with a heading per section (05 M22 A11y); each row is a radio, 56 dp at the
// default text size (S0-90: its two lines centred, no vertical padding), named by its short name and its
// address line, a recent one ending in "recent". For Maestro a row's test id is `<testID>.<code>`
// (05 §4.8: `find.campus.CSM`), the recent copy `<testID>.recent.<code>`. The rows are props (the active
// `campuses` rows): no campus is written here, and there is no free-text destination. With no row and no
// search it shows the field alone. The screen owns the scrolling. While the field holds text, its end slot
// has "Clear search" (the `decline` close glyph, a 48 dp button), which empties it: 05 M22's "full list one
// tap away" from "No campus matches" (decided by Claude, Sat 28 Nov 2026). Paper's `right` slot is the end:
// React Native swaps left and right in a right-to-left layout. The placeholder is drawn on one line, ended
// by "…" when the text is too large for it, and the field keeps the whole label as its name (the device run
// of B30: Android wrapped its own placeholder at 320 dp and font 2.0, and the 56 dp field cut the second
// line; decided by Claude, Wed 2 Dec 2026, the growing field left as the student's question).
// Each row leads with the S6-WhereTo board's mark (issue 1418): history for a recent campus, else the campus.
import type { Database } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { useState, useEffect, type ReactNode } from 'react';
import {
  TextInput as NativeTextInput,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  Keyboard,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TextInput, TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { NO_CAP, RIPPLE, hiddenFromAccessibility } from './state';
import { useAnnounce } from './useAnnounce';

type CampusRow = Database['public']['Tables']['campuses']['Row'];

/** What the picker reads of a `campuses` row. */
export type CampusOption = Pick<
  CampusRow,
  'id' | 'code' | 'short_name' | 'name' | 'aliases' | 'address' | 'sort'
>;

/** The most rows of the "Recent" group (05 M22). */
export const RECENT_CAMPUSES_MAX = 3;

export interface CampusPickerProps {
  /** The active campuses, in any order. */
  campuses: readonly CampusOption[];
  /** The member's recent campus ids, the most recent first. */
  recentIds?: readonly string[];
  selectedId?: string | null;
  onSelect: (campusId: string) => void;
  /** Drawn between Recent and All campuses (M22's Saved rides), not while the field holds text. */
  between?: ReactNode;
  testID?: string;
}

/** Lower case, without accents or outer spaces: "Élysée " and "elysee" are the same search. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/gu, '').toLowerCase().trim();
}

/** The paddings and margins of a style: the room Paper gives its input, the icons' room included (a margin). */
function insetsOf(style: StyleProp<TextStyle>): TextStyle {
  return Object.fromEntries(
    Object.entries(StyleSheet.flatten(style) ?? {}).filter(([key]) =>
      /^(padding|margin)/u.test(key),
    ),
  );
}

/** The campuses a search finds, by `sort`; every one of them for an empty search. */
export function searchCampuses<Row extends CampusOption>(
  campuses: readonly Row[],
  query: string,
): Row[] {
  const wanted = fold(query);
  return campuses
    .filter((campus) =>
      [campus.short_name, campus.name, campus.code, ...campus.aliases].some((text) =>
        fold(text).includes(wanted),
      ),
    )
    .sort((a, b) => a.sort - b.sort);
}

export function CampusPicker({
  campuses,
  recentIds = [],
  selectedId = null,
  onSelect,
  between,
  testID = 'campus-picker',
}: CampusPickerProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const searching = fold(query) !== '';
  const all = searchCampuses(campuses, query);
  const recent = searching
    ? []
    : recentIds
        .map((id) => campuses.find((campus) => campus.id === id))
        .filter((campus) => campus !== undefined)
        .slice(0, RECENT_CAMPUSES_MAX);
  const searchLabel = t('find.campus.search.placeholder');
  const [keyboard, setKeyboard] = useState(0);
  // Android reports the keyboard's height without the navigation bar under it.
  const { bottom } = useSafeAreaInsets();
  const room = keyboard === 0 || Platform.OS !== 'android' ? keyboard : keyboard + bottom;
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (event) =>
      setKeyboard(event.endCoordinates.height),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const clearSize = theme.size.touchMin;

  const heading = (text: string) => (
    <AppText
      role="sectionTitle"
      style={{
        color: theme.colors.onSurfaceVariant,
        paddingHorizontal: theme.space['4'],
        paddingTop: theme.space['4'],
        paddingBottom: theme.space['1'],
      }}
    >
      {text}
    </AppText>
  );
  // The S6-WhereTo board's leading marks, decorative: the row's name says which group it is in.
  const mark = (kind: 'history' | 'campus') => (
    <View
      testID={`${testID}-mark-${kind}`}
      {...hiddenFromAccessibility}
      style={{
        width: tokens.size.listMark,
        height: tokens.size.listMark,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: kind === 'history' ? theme.radius.full : theme.radius.sm,
        backgroundColor: kind === 'history' ? theme.colors.elevation.level3 : theme.colors.primary,
      }}
    >
      <AppIcon
        name={kind}
        size="stripLarge"
        color={kind === 'history' ? 'onSurfaceVariant' : 'onPrimary'}
      />
    </View>
  );
  const row = (campus: CampusOption, group: 'recent' | 'all') => (
    <TouchableRipple
      key={`${group}-${campus.id}`}
      onPress={() => onSelect(campus.id)}
      rippleColor={withAlpha(theme.colors.onSurface, RIPPLE)}
      accessibilityRole="radio"
      accessibilityLabel={
        group === 'recent'
          ? t('find.campus.row.recent.a11y', { campus: campus.short_name, area: campus.address })
          : `${campus.short_name}, ${campus.address}`
      }
      accessibilityState={{ checked: campus.id === selectedId }}
      testID={group === 'recent' ? `${testID}.recent.${campus.code}` : `${testID}.${campus.code}`}
      style={{
        minHeight: tokens.layout.listRowOneLine,
        minWidth: theme.size.touchMin,
        justifyContent: 'center',
        paddingHorizontal: theme.space['4'],
      }}
    >
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['3'],
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.outlineVariant,
        }}
      >
        {mark(group === 'recent' ? 'history' : 'campus')}
        <View
          style={{
            flex: 1,
            alignSelf: 'stretch',
            justifyContent: 'center',
          }}
        >
          <AppText role="body" numberOfLines={2} style={{ color: theme.colors.onSurface }}>
            {campus.short_name}
          </AppText>
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {campus.address}
          </AppText>
        </View>
      </View>
    </TouchableRipple>
  );

  // Said on iPhone as it appears (07 §9.2); Android reads the live line.
  const none =
    all.length === 0 && searching ? t('find.campus.empty', { query: query.trim() }) : null;
  useAnnounce(none, { after: 800 }); // once the typing pauses
  const recentRows =
    recent.length === 0 ? null : (
      <>
        {heading(t('find.campus.recent'))}
        {recent.map((campus) => row(campus, 'recent'))}
      </>
    );
  const allRows = (
    <>
      {heading(t('find.campus.all'))}
      {all.map((campus) => row(campus, 'all'))}
    </>
  );

  return (
    // Room to scroll the last rows above the keyboard: an edge-to-edge window does not resize (B06).
    <View testID={testID} style={{ paddingBottom: room }}>
      <View
        testID={`${testID}-search-box`}
        // 12 dp under the small top bar (issue 1418, find-6).
        style={{
          paddingHorizontal: theme.space['4'],
          paddingTop: theme.space[Platform.OS === 'ios' ? '2' : '3'],
        }}
      >
        <TextInput
          mode="outlined"
          value={query}
          onChangeText={setQuery}
          placeholder={searchLabel}
          accessibilityLabel={searchLabel}
          accessibilityRole="search"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          maxFontSizeMultiplier={NO_CAP}
          left={
            <TextInput.Icon
              icon={() => <AppIcon name="action.find" />}
              {...hiddenFromAccessibility}
            />
          }
          right={
            query === '' ? undefined : (
              <TextInput.Icon
                icon={() => <AppIcon name="decline" />}
                onPress={() => setQuery('')}
                accessibilityLabel={t('find.campus.search.clear.a11y')}
                // The pressable itself is 48 × 48, as AppIconButton's is (Paper's is 40).
                style={{ width: clearSize, height: clearSize, margin: 0 }}
                contentStyle={{ width: clearSize, height: clearSize }}
                testID={`${testID}-clear`}
              />
            )
          }
          outlineStyle={{ borderRadius: theme.radius.md }}
          style={{ backgroundColor: theme.colors.surface }}
          contentStyle={{ minHeight: theme.size.touchMin }}
          // Android wraps the field's own placeholder and the field cuts its second line (320 dp, font
          // 2.0): that one is not drawn, and this one, on one line in the input's own box, is (Paper's
          // input style, so its insets, the icon's room included; `body` is Paper's bodyLarge).
          placeholderTextColor="transparent"
          render={(input) => (
            <View style={{ flexGrow: 1 }}>
              <NativeTextInput {...input} />
              {query === '' ? (
                <View
                  pointerEvents="none"
                  style={[
                    { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 },
                    insetsOf(input.style as StyleProp<TextStyle>),
                    { justifyContent: 'center' },
                  ]}
                >
                  <AppText
                    role="body"
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    maxFontSizeMultiplier={NO_CAP}
                    style={{ color: theme.colors.onSurfaceVariant }}
                    {...hiddenFromAccessibility}
                    testID={`${testID}-search-placeholder`}
                  >
                    {searchLabel}
                  </AppText>
                </View>
              ) : null}
            </View>
          )}
          testID={`${testID}-search`}
        />
      </View>
      {all.length > 0 ? (
        between === undefined || searching ? (
          <View accessibilityRole="radiogroup" testID={`${testID}-list`}>
            {recentRows}
            {allRows}
          </View>
        ) : (
          // What stands between is no radio: one group above it and one below.
          <View testID={`${testID}-list`}>
            {recentRows === null ? null : <View accessibilityRole="radiogroup">{recentRows}</View>}
            {between}
            <View accessibilityRole="radiogroup">{allRows}</View>
          </View>
        )
      ) : searching ? (
        <AppText
          role="body"
          accessibilityLiveRegion="polite"
          style={{ color: theme.colors.onSurface, padding: theme.space['4'] }}
        >
          {none}
        </AppText>
      ) : null}
    </View>
  );
}
