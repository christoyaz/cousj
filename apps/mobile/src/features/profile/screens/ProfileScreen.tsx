// M15, the Profile tab's content (05 M15 as amended by S0-124 and S0-81; the S11-Profile board; a11y
// annotations M15): a centred header (the avatar, the full name with the Verified check only when earned,
// read as one text "Maya Khoury, Verified", the faculty only when the member added it, an outlined Edit
// profile), then the rows grouped under their headers, and Sign out alone at the end: a row with the logout
// icon and the label in red, no fill and no chevron, as the S11-Profile board draws it. No role
// (S0-19, S0-37) and no "New" tag (S0-35). "Your rides" holds only extras (My cars X1, Ratings X4, Wallet
// X6, Your impact X3); the group is drawn once one of them is on, "Your impact" behind features.impact with the
// member's CO₂ figure under it (S0-130). The large title "Profile" is the tab's top
// bar. ProfileTab (ProfileTab.tsx) feeds it from useMyProfile and confirms Sign out in a sheet.
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { usd } from '../../cost-share';
import { co2Amount, type ImpactRow } from '../../impact';
import type { WalletRow } from '../../wallet';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText, Avatar, ListRow, VerifiedBadge } from '../../../ui';
import { InsetDivider } from '../../../ui/ListRow';
import { OfflineNotice } from '../../connection';

export type ProfileDestination =
  | 'editProfile'
  | 'ratings'
  | 'impact'
  | 'wallet'
  | 'privacyCentre'
  | 'blockedMembers'
  | 'myReports'
  | 'myCars'
  | 'settings'
  | 'help'
  | 'charter';

export interface ProfileScreenProps {
  fullName: string;
  /** `get_my_profile`'s boolean `verified`, the same one others see (S0-35, S0-38). */
  verified: boolean;
  /** The faculty the member added, as its label; null when none. */
  faculty: string | null;
  onOpen: (destination: ProfileDestination) => void;
  /** App-only sign-out (Q85, option A): the route confirms and signs out. */
  onSignOut: () => void;
  /** X1: the extra is on, so "Your rides" shows My cars. */
  showCars?: boolean;
  /** features.ratings is on: "Your rides" has the Ratings & reliability row (X4). */
  ratings?: boolean;
  /** "Your impact" (X3); left out while features.impact is not on: no row (S-FLAG). */
  impact?: ImpactRow;
  /** The test wallet (X6); left out while features.wallet is off or the member has none. */
  wallet?: WalletRow;
}

interface Row {
  destination: ProfileDestination;
  title: string;
  icon?: AppIconName;
  supporting?: string;
}

const CO2_ROW = {
  kg: tk('profile.row.impact.co2.kg'),
  t: tk('profile.row.impact.co2.t'),
} as const;

export function ProfileScreen({
  fullName,
  verified,
  faculty,
  onOpen,
  onSignOut,
  showCars = false,
  ratings = false,
  impact,
  wallet,
}: ProfileScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  let co2: string | undefined;
  if (impact?.co2G === null) co2 = t('impact.unavailable');
  else if (impact?.co2G !== undefined) {
    const { value, unit } = co2Amount(impact.co2G);
    co2 = t(CO2_ROW[unit], { value });
  }
  const groups: { title: string; rows: Row[] }[] = [
    ...(showCars || ratings || wallet !== undefined || impact !== undefined
      ? [
          {
            title: t('profile.section.rides'),
            rows: [
              ...(showCars
                ? [
                    {
                      destination: 'myCars' as const,
                      title: t('profile.row.cars'),
                      icon: 'car.details' as const,
                    },
                  ]
                : []),
              ...(ratings
                ? [
                    {
                      destination: 'ratings' as const,
                      title: t('profile.row.ratings'),
                      icon: 'rating.off' as const,
                    },
                  ]
                : []),
              ...(wallet !== undefined
                ? [
                    {
                      destination: 'wallet' as const,
                      title: t('profile.row.wallet'),
                      icon: 'wallet' as const,
                      supporting: t('profile.row.wallet.balance', {
                        value: `$${usd(wallet.balanceMinor)}`,
                      }),
                    },
                  ]
                : []),
              ...(impact !== undefined
                ? [
                    {
                      destination: 'impact' as const,
                      title: t('profile.row.impact'),
                      icon: 'impact' as const,
                      supporting: co2,
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
    {
      title: t('profile.section.privacySafety'),
      rows: [
        { destination: 'privacyCentre', title: t('profile.row.privacyCentre'), icon: 'privacy' },
        { destination: 'blockedMembers', title: t('profile.row.blocked'), icon: 'block' },
        { destination: 'myReports', title: t('profile.row.reports'), icon: 'report' },
      ],
    },
    {
      title: t('profile.section.app'),
      rows: [
        { destination: 'settings', title: t('profile.row.settings'), icon: 'settings' },
        { destination: 'help', title: t('common.helpAndContact'), icon: 'help' },
        // No icon in 07 §4 means "a legal document" yet: the row waits for one (decisions log, B26).
        { destination: 'charter', title: t('legal.charter.title') },
      ],
    },
  ];
  return (
    <ScrollView
      testID="profile"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: theme.colors.surface }}
      contentContainerStyle={{ paddingBottom: theme.space['6'] }}
    >
      <OfflineNotice />
      <View
        style={{
          alignItems: 'center',
          gap: theme.space['2'],
          paddingVertical: theme.space['4'],
          paddingHorizontal: tokens.layout.gutter,
        }}
      >
        <Avatar name={fullName} size="xl" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['1'] }}>
          <AppText
            role="cardTitle"
            accessibilityLabel={verified ? `${fullName}, ${t('common.verified')}` : fullName}
            style={{ color: theme.colors.onSurface, textAlign: 'center', flexShrink: 1 }}
          >
            {fullName}
          </AppText>
          <VerifiedBadge verified={verified} variant="inline" decorative />
        </View>
        {faculty === null ? null : (
          <AppText
            role="secondary"
            style={{ color: theme.colors.onSurfaceVariant, textAlign: 'center' }}
          >
            {faculty}
          </AppText>
        )}
        <View style={{ marginTop: theme.space['2'] }}>
          <AppButton
            label={t('profile.edit')}
            variant="tertiary"
            onPress={() => onOpen('editProfile')}
            testID="profile-edit"
          />
        </View>
      </View>
      <View testID="profile-edit-gap" style={{ height: theme.space['2'] }} />
      <InsetDivider testID="profile-edit-divider" />
      {groups.map((group) => (
        <View key={group.title} style={{ paddingTop: theme.space['2'] }}>
          <AppText
            role="sectionTitle"
            style={{
              color: theme.colors.onSurfaceVariant,
              paddingHorizontal: tokens.layout.gutter,
              paddingVertical: theme.space['2'],
            }}
          >
            {group.title}
          </AppText>
          {group.rows.map((row) => (
            <ListRow
              key={row.destination}
              title={row.title}
              supporting={row.supporting}
              leading={row.icon === undefined ? undefined : <AppIcon name={row.icon} />}
              onPress={() => onOpen(row.destination)}
              divider="inset"
              testID={`profile-row-${row.destination}`}
            />
          ))}
        </View>
      ))}
      <View style={{ paddingTop: theme.space['3'] }}>
        <ListRow
          title={t('common.signOut')}
          leading={<AppIcon name="logout" color="error" />}
          destructive
          onPress={onSignOut}
          testID="profile-sign-out"
        />
      </View>
    </ScrollView>
  );
}
