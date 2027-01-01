// M66b, About (05 §3.2, `(app)/settings/about`; 07 §6.1): version, build, commit and environment, the map and car-data credits,
// the open-source licences, which open in place, the authors (when the build names them) and the AI-use line. The full USJ logo waits for USJ's files (07 B-3).
import { useSmallBarMinHeight } from '../../../ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getBuildInfo } from '../../../lib/buildInfo';
import { getAuthors } from '../../../lib/env';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton } from '../../../ui/AppIconButton';
import { AppText } from '../../../ui/AppText';
import { AttributionControl } from '../../../ui/AttributionControl';
import licences from '../licences.json';

export function AboutScreen() {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const router = useRouter();
  const info = getBuildInfo();
  const authors = getAuthors();
  const [open, setOpen] = useState(false);
  // Below the status bar, so the title is not drawn under it (B04d).
  const { top, bottom } = useSafeAreaInsets();
  const barMinHeight = useSmallBarMinHeight();
  const rows: [string, string | null][] = [
    [t('settings.about.version'), info.version],
    [t('settings.about.build'), info.build],
    [t('settings.about.commit'), info.commit],
    [t('settings.about.environment'), info.environment],
  ];
  const ink = { color: theme.colors.onSurface };
  const quiet = { color: theme.colors.onSurfaceVariant };
  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.surface }}
      contentContainerStyle={{
        paddingHorizontal: theme.space['4'],
        paddingBottom: theme.space['6'],
      }}
    >
      {/* The page ends above the navigation bar, as the other pages of Settings and Help do. */}
      <View style={{ paddingBottom: bottom }}>
        <View
          testID="about-bar"
          style={{
            // Android's bar starts 4 dp from the screen's edge, as on the other pages.
            marginStart: Platform.OS === 'ios' ? 0 : theme.space['1'] - theme.space['4'],
            paddingTop: top,
            minHeight: barMinHeight,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space['1'],
          }}
        >
          <AppIconButton
            icon="back"
            accessibilityLabel={t('common.back.a11y')}
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/');
            }}
            testID="about-back"
          />
          <AppText role="screenTitle" style={ink}>
            {t('settings.about.title')}
          </AppText>
        </View>
        {rows.map(([label, value]) => (
          <View key={label} style={{ paddingTop: theme.space['3'] }}>
            <AppText role="caption" style={quiet}>
              {label}
            </AppText>
            <AppText role="body" style={ink}>
              {value ?? t('settings.about.unknown')}
            </AppText>
          </View>
        ))}
        <View style={{ paddingTop: theme.space['6'], gap: theme.space['2'] }}>
          <AppText role="sectionTitle" style={ink}>
            {t('settings.about.mapCredits')}
          </AppText>
          <AttributionControl testID="about-map-credit" />
          <AppText role="body" style={ink}>
            {t('settings.about.mapStyle')}
          </AppText>
          {/* ADEME's Licence Ouverte asks for the source and the date of its data (the car list). */}
          <AppText role="body" style={ink}>
            {t('settings.about.carData')}
          </AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          style={{
            minHeight: theme.size.touchMin,
            justifyContent: 'center',
            marginTop: theme.space['4'],
          }}
        >
          <AppText role="button" style={{ color: theme.colors.primary }}>
            {t('settings.about.licences')}
          </AppText>
        </Pressable>
        {open ? (
          <View style={{ gap: theme.space['2'] }}>
            {licences.libraries.map(({ name, licence }) => (
              <AppText key={name} role="body" style={ink}>
                {t('settings.about.library', { name, licence })}
              </AppText>
            ))}
            <AppText role="caption" style={quiet}>
              {licences.mapStyleNotices}
            </AppText>
          </View>
        ) : null}
        <View style={{ paddingTop: theme.space['4'], gap: theme.space['2'] }}>
          {authors ? (
            <AppText role="body" style={ink}>
              {t('settings.about.authors', { names: authors })}
            </AppText>
          ) : null}
          <AppText role="body" style={ink}>
            {t('settings.about.aiUse')}
          </AppText>
        </View>
        <AppText role="body" style={[ink, { paddingTop: theme.space['4'] }]}>
          {t('common.reportsContact')}
        </AppText>
      </View>
    </ScrollView>
  );
}
