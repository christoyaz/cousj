// The component gallery (07 §11.6): colours, type, spacing, icons and every component of the `ui` barrel in its
// states. A developer tool: its labels are token and component names, not product copy, so they are not i18n keys.
import { tokens } from '@cousj/design-tokens';
import { icons, type AppIconName } from '@cousj/design-tokens/icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppIcon, AppText, ToggleChip, type TextRole } from '../../../ui';
import { catalogue, Heading, Still } from '../catalogue';
import { S } from '../samples';

const PAGES = { colours: S.colours, type: S.typeSpaceAndIcons, components: S.components };
type Page = keyof typeof PAGES;

function Colours() {
  const theme = useAppTheme();
  const colours = Object.entries(theme.colors).flatMap(([name, value]: [string, unknown]) =>
    typeof value === 'string' ? [{ name, value }] : [],
  );
  return colours.map(({ name, value }) => (
    <View key={name} style={styles.row}>
      <View
        style={[styles.swatch, { backgroundColor: value, borderColor: theme.colors.outline }]}
      />
      <AppText role="body">{name}</AppText>
      <AppText role="caption">{value}</AppText>
    </View>
  ));
}

function TypeAndSpace() {
  const theme = useAppTheme();
  const names = (Object.keys(icons) as AppIconName[]).filter((name) => icons[name].mdi !== null);
  return (
    <>
      <Heading title={S.type} />
      {(Object.keys(tokens.font.role) as TextRole[]).map((role) => (
        <AppText key={role} role={role}>
          {role}
        </AppText>
      ))}
      <Heading title={S.space} />
      {Object.entries(tokens.space).map(([name, value]) => (
        <View key={name} style={styles.row}>
          <View style={[styles.bar, { width: value, backgroundColor: theme.colors.primary }]} />
          <AppText role="caption">{name}</AppText>
          <AppText role="caption">{value}</AppText>
        </View>
      ))}
      <Heading title={S.icons} />
      {names.map((name) => (
        <View key={name} style={styles.row}>
          <AppIcon name={name} />
          <AppText role="caption">{name}</AppText>
        </View>
      ))}
    </>
  );
}

export function GalleryScreen() {
  const [page, setPage] = useState<Page>('colours');
  const [still, setStill] = useState(false);
  const insets = useSafeAreaInsets();
  // The root stack draws no header, so the page keeps clear of the system bars itself.
  const safe = {
    paddingTop: tokens.space[4] + insets.top,
    paddingBottom: tokens.space[4] + insets.bottom,
  };
  return (
    <ScrollView testID="gallery" contentContainerStyle={[styles.page, safe]}>
      <View style={styles.pages}>
        <View style={styles.pages} accessibilityRole="radiogroup">
          {(Object.keys(PAGES) as Page[]).map((key) => (
            <ToggleChip
              key={key}
              kind="radio"
              label={PAGES[key]}
              testID={`gallery-page-${key}`}
              checked={page === key}
              onChange={() => setPage(key)}
            />
          ))}
        </View>
        <ToggleChip
          label={S.holdStill}
          testID="gallery-still"
          checked={still}
          onChange={setStill}
        />
      </View>
      {page === 'colours' ? <Colours /> : null}
      {page === 'type' ? <TypeAndSpace /> : null}
      <Still.Provider value={still}>
        {page === 'components'
          ? Object.entries(catalogue).map(([name, Section]) => (
              <View key={name} style={styles.section}>
                <Heading title={name} />
                <Section />
              </View>
            ))
          : null}
      </Still.Provider>
      {/* e2e/maestro/gallery.yaml scrolls each page until this shows; a text, so no view flattening drops it. */}
      <AppText role="caption" testID="gallery-end">
        {S.endOfPage}
      </AppText>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: tokens.space[4], gap: tokens.space[3] },
  pages: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[3] },
  swatch: { width: tokens.space[8], height: tokens.space[8], borderWidth: 1 },
  bar: { height: tokens.space[3] },
  section: { gap: tokens.space[3] },
});
