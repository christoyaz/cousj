// M58, the Privacy centre (05 M58 as amended by S0-126; the S11-Privacy board, K2): a pure screen of rows only.
// "What CoUSJ keeps about you" first, with no supporting line (it opens the list); then, under "Your
// choices", Consents, Download my data, the Privacy notice and the data-protection contact; then Delete my
// account in red, apart. Every row has an icon, so the titles line up (issue 1418). The contact row shows only when the config holds an address. What each row
// opens, and Back, are the caller's.
import { tokens } from '@cousj/design-tokens';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppIcon, AppText, ListRow } from '../../../ui';
import { PrivacyBar } from '../components/PrivacyBar';

export type PrivacyDestination =
  'whatWeKeep' | 'consents' | 'export' | 'notice' | 'contact' | 'delete';

export interface PrivacyCentreScreenProps {
  /** True once the config holds a contact address: the contact row shows. */
  contact: boolean;
  onOpen: (destination: PrivacyDestination) => void;
  onBack: () => void;
}

interface Row {
  destination: PrivacyDestination;
  title: string;
  icon: AppIconName;
}

export function PrivacyCentreScreen({ contact, onOpen, onBack }: PrivacyCentreScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const choices: Row[] = [
    { destination: 'consents', title: t('privacy.row.consents'), icon: 'privacy.consents' },
    { destination: 'export', title: t('privacy.row.downloadData'), icon: 'export' },
    { destination: 'notice', title: t('legal.doc.privacy_notice'), icon: 'consent.notice' },
    ...(contact
      ? [
          {
            destination: 'contact' as const,
            title: t('privacy.row.contactDpo'),
            icon: 'mail' as const,
          },
        ]
      : []),
  ];
  const row = ({ destination, title, icon }: Row) => (
    <ListRow
      divider
      key={destination}
      title={title}
      leading={<AppIcon name={icon} testID={`privacy-icon-${destination}`} />}
      onPress={() => onOpen(destination)}
      testID={`privacy-row-${destination}`}
    />
  );
  return (
    <View testID="privacy-centre" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <PrivacyBar title={t('privacy.title')} onBack={onBack} testID="privacy-centre-bar" />
      <ScrollView
        contentContainerStyle={{
          paddingTop: theme.space['2'],
          paddingBottom: bottom + theme.space['6'],
        }}
      >
        {row({ destination: 'whatWeKeep', title: t('privacy.row.whatWeKeep'), icon: 'privacy' })}
        <AppText
          role="sectionTitle"
          style={{
            color: theme.colors.onSurfaceVariant,
            paddingHorizontal: tokens.layout.gutter,
            paddingTop: theme.space['4'],
            paddingBottom: theme.space['2'],
          }}
        >
          {t('privacy.section.choices')}
        </AppText>
        {choices.map(row)}
        <View style={{ paddingTop: theme.space['3'] }}>
          <ListRow
            divider
            title={t('privacy.row.deleteAccount')}
            leading={<AppIcon name="delete" color="error" testID="privacy-icon-delete" />}
            destructive
            onPress={() => onOpen('delete')}
            testID="privacy-row-delete"
          />
        </View>
      </ScrollView>
    </View>
  );
}
