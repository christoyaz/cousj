// M64 Settings (05 M64 as amended by S0-125; B26): only the settings, nothing the Profile tab already has.
// "On this phone": Notifications and Location (each with the phone's state; a press opens the phone's settings
// for the app), Navigation app (S0-114: the one app Navigate opens, kept on this phone; "Ask each time" until
// one is chosen) and Language, a read-only line. "About CoUSJ": Privacy notice (M66) and About (M66b).
// Emergency numbers (X5) shows while its flag is on; Help & contact, the charter and Sign out stay on
// Profile; the Developer menu is another part. M65's per-type switches (X7) have their own row, shown only while
// the server offers them. The pure screen: the route reads
// the phone, saves the choice and navigates.
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tk } from '@cousj/i18n';
import { tokens } from '@cousj/design-tokens';
import { ScrollView, View } from 'react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppIcon,
  AppIconButton,
  AppText,
  ListRow,
  ModalSheet,
  SectionHeader,
  ToggleChip,
} from '../../../ui';
import { getBuildInfo } from '../../../lib/buildInfo';
import { InsetDivider } from '../../../ui/ListRow';
import type { NavApp } from '../../trip';
import { SheetTitle } from '../../../ui/SheetTitle';

/** What the phone says about a permission; null while it is being read. */
export type PhoneState = 'on' | 'off' | 'undetermined' | 'unknown';

export type SettingsDestination = 'emergency' | 'privacyNotice' | 'about' | 'notificationTypes';

export interface SettingsScreenProps {
  notifications: PhoneState | null;
  location: PhoneState | null;
  /** The saved app; null is "Ask each time". */
  navApp: NavApp | null;
  /** "Other app" (the `geo:` intent) is offered on Android only (M37). */
  android: boolean;
  /** X7's per-type switches (M65): the row shows only while the server offers them. */
  notificationTypes?: boolean;
  /** X5: the Emergency numbers row shows while features.urgence is on. */
  emergency?: boolean;
  onOpenPhoneSettings: () => void;
  onChooseNavApp: (app: NavApp | null) => void;
  onOpen: (destination: SettingsDestination) => void;
  onBack: () => void;
}

const STATE_KEY = {
  on: tk('settings.state.on'),
  off: tk('settings.state.off'),
  undetermined: tk('settings.state.undetermined'),
  unknown: tk('settings.state.unknown'),
} as const satisfies Record<PhoneState, string>;

const APP_KEY = {
  google_maps: tk('settings.navApp.google_maps'),
  waze: tk('settings.navApp.waze'),
  other: tk('settings.navApp.other'),
} as const satisfies Record<NavApp, string>;

/** Between the two parts of Language's second line (M64). */
const SEPARATOR = ' · ';

export function SettingsScreen({
  notifications,
  location,
  navApp,
  android,
  notificationTypes = false,
  emergency = false,
  onOpenPhoneSettings,
  onChooseNavApp,
  onOpen,
  onBack,
}: SettingsScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { version } = getBuildInfo();
  const { top, bottom } = useSafeAreaInsets();
  const [choosing, setChoosing] = useState(false);

  const stateLine = (state: PhoneState | null) =>
    state === null ? t('settings.state.loading') : t(STATE_KEY[state]);
  const mark = (icon: AppIconName) => <AppIcon name={icon} color="onSurface" />;

  const choices: { app: NavApp | null; label: string }[] = [
    { app: 'google_maps', label: t(APP_KEY.google_maps) },
    { app: 'waze', label: t(APP_KEY.waze) },
    ...(android ? [{ app: 'other' as const, label: t(APP_KEY.other) }] : []),
    { app: null, label: t('settings.navApp.ask') },
  ];

  return (
    <View testID="settings" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      {/* Behind the open sheet the page is not read (a11y P9). */}
      <View
        style={{ flex: 1 }}
        importantForAccessibility={choosing ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={choosing}
      >
        <View
          style={{
            paddingTop: top,
            paddingHorizontal: theme.space['1'],
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space['1'],
          }}
        >
          <AppIconButton
            icon="back"
            accessibilityLabel={t('common.back')}
            onPress={onBack}
            testID="settings-back"
          />
          <AppText
            role="screenTitle"
            accessibilityRole="header"
            style={{ flex: 1, color: theme.colors.primary }}
          >
            {t('settings.title')}
          </AppText>
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: theme.space['6'] + bottom }}>
          <View style={{ paddingTop: theme.space['2'] }}>
            <SectionHeader title={t('settings.group.phone')} />
            <ListRow
              title={t('settings.notifications.title')}
              supporting={stateLine(notifications)}
              divider="inset"
              leading={mark('inbox')}
              accessibilityHint={t('settings.openSettings.hint')}
              onPress={onOpenPhoneSettings}
              testID="settings-row-notifications"
            />
            {notificationTypes ? (
              <ListRow
                title={t('settings.types.row')}
                divider="inset"
                leading={mark('inbox')}
                onPress={() => onOpen('notificationTypes')}
                testID="settings-row-notificationTypes"
              />
            ) : null}
            <ListRow
              title={t('settings.location.title')}
              supporting={stateLine(location)}
              divider="inset"
              leading={mark('spot')}
              accessibilityHint={t('settings.openSettings.hint')}
              onPress={onOpenPhoneSettings}
              testID="settings-row-location"
            />
            <ListRow
              title={t('settings.navApp.title')}
              supporting={navApp === null ? t('settings.navApp.ask') : t(APP_KEY[navApp])}
              divider="inset"
              leading={mark('navigate')}
              onPress={() => setChoosing(true)}
              testID="settings-row-navApp"
            />
            {/* Read-only: not a button, so no press feedback or chevron promises a choice. */}
            <View
              accessible
              accessibilityLabel={[
                t('settings.language.title'),
                t('settings.language.value'),
                t('settings.language.later'),
              ].join(', ')}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space['4'],
                minHeight: tokens.layout.listRowOneLine + theme.space['1'],
                paddingHorizontal: theme.space['4'],
                paddingVertical: theme.space['2'],
              }}
              testID="settings-language"
            >
              <AppIcon name="language" color="onSurface" />
              <View style={{ flex: 1 }}>
                <AppText role="body">{t('settings.language.title')}</AppText>
                <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
                  {[t('settings.language.value'), t('settings.language.later')].join(SEPARATOR)}
                </AppText>
              </View>
            </View>
            <InsetDivider testID="settings-language-divider" />
          </View>
          <View style={{ paddingTop: theme.space['2'] }} testID="settings-about-group">
            <SectionHeader title={t('settings.group.about')} />
            {emergency ? (
              <ListRow
                title={t('settings.emergency.title')}
                divider="inset"
                leading={mark('emergency')}
                onPress={() => onOpen('emergency')}
                testID="settings-row-emergency"
              />
            ) : null}
            <ListRow
              title={t('settings.privacyNotice.title')}
              divider="inset"
              leading={mark('document')}
              onPress={() => onOpen('privacyNotice')}
              testID="settings-row-privacyNotice"
            />
            <ListRow
              title={t('settings.about.title')}
              supporting={version === null ? undefined : t('settings.about.subtitle', { version })}
              divider="inset"
              leading={mark('status.info')}
              onPress={() => onOpen('about')}
              testID="settings-row-about"
            />
          </View>
        </ScrollView>
      </View>
      <ModalSheet visible={choosing} onDismiss={() => setChoosing(false)}>
        <View
          style={{
            paddingHorizontal: theme.space['4'],
            paddingBottom: theme.space['4'],
            gap: theme.space['3'],
          }}
        >
          <SheetTitle title={t('settings.navApp.title')} />
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('settings.navApp.note')}
          </AppText>
          {/* 8 dp above and below and 16 dp between: each 32 dp chip has its 48 dp of touch. */}
          <View
            testID="settings-navApp-group"
            style={{
              paddingVertical: theme.space['2'],
              gap: theme.space['4'],
              alignItems: 'flex-start',
            }}
          >
            {choices.map((choice) => (
              <ToggleChip
                key={choice.app ?? 'ask'}
                kind="radio"
                label={choice.label}
                checked={navApp === choice.app}
                onChange={() => {
                  setChoosing(false);
                  onChooseNavApp(choice.app);
                }}
                testID={`settings-navApp-${choice.app ?? 'ask'}`}
              />
            ))}
          </View>
          <AppButton
            size="lg"
            variant="tertiary"
            label={t('common.close')}
            onPress={() => setChoosing(false)}
            testID="settings-navApp-close"
          />
        </View>
      </ModalSheet>
    </View>
  );
}
