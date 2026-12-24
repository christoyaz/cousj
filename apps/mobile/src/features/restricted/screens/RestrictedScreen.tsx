// M09 "Account suspended" / "Account closed" (05 §5 M09, S0-82; the S4-Blocked F3 and F4 boards): a page in
// the first-run page's pattern. Top to bottom: the headline; in grey the date and reason line ("Until Mon
// 12 Oct · Reason: unsafe driving", a closed account the reason only) and "Upcoming trips and bookings were
// cancelled."; three rows with an icon and a chevron, parted by thin lines (Download my data → M60, Delete
// my account → M61, Help & contact → M67); and Sign out, outlined, at the bottom. Only the reason's category
// is shown, from its code, never the moderator's own words (02): a code the app does not know drops the
// reason part, as no code does. No member role is shown. A pure screen: the account state and the four
// actions are the caller's (the boot runner, 05 §6.1). Delete my account takes `delete` (delete-outline, as
// on M58), not the board's person glyph: the a11y checklist settles it (D-9, DR-8, X10; 07 §4).
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tk } from '@cousj/i18n';
import { Fragment } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText, ListRow } from '../../../ui';
import { PageHeadline } from '../../onboarding';

/**
 * The reason categories of a suspension or a ban, by the code the server stores (02 §6.7.3, S0-82).
 * A Map, so a name every object carries ("constructor") is no code.
 */
const REASONS: ReadonlyMap<string, string> = new Map([
  ['unsafe_driving', tk('restricted.reason.unsafeDriving')],
  ['harassment', tk('restricted.reason.harassment')],
  ['false_information', tk('restricted.reason.falseInformation')],
  ['repeated_no_shows', tk('restricted.reason.noShows')],
  ['other', tk('restricted.reason.other')],
]);

interface RestrictedActions {
  onDownloadData: () => void;
  onDeleteAccount: () => void;
  onHelp: () => void;
  onSignOut: () => void;
}

export type RestrictedScreenProps = RestrictedActions & {
  /** The moderator's reason code (B40); null or unknown shows no reason. */
  reasonCode?: string | null;
} & (
    | {
        status: 'suspended';
        /** get_my_account_state's `suspended_until`, ISO 8601: set while a suspension runs. */
        suspendedUntil: string;
      }
    | { status: 'banned' }
  );

export function RestrictedScreen(props: RestrictedScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const gutter = theme.space['6']; // 24 dp, as the S4-Blocked boards draw the page's margins
  const reasonKey =
    props.reasonCode === undefined || props.reasonCode === null
      ? undefined
      : REASONS.get(props.reasonCode);
  const reason = reasonKey === undefined ? undefined : t(reasonKey);
  let detail: string | null;
  if (props.status === 'suspended') {
    const date = formatDate(new Date(props.suspendedUntil));
    detail =
      reason === undefined
        ? t('restricted.suspended.until', { date })
        : t('restricted.suspended.detail', { date, reason });
  } else {
    detail = reason === undefined ? null : t('restricted.closed.detail', { reason });
  }
  const rows: { id: string; icon: AppIconName; title: string; onPress: () => void }[] = [
    {
      id: 'downloadData',
      icon: 'export',
      title: t('privacy.row.downloadData'),
      onPress: props.onDownloadData,
    },
    {
      id: 'deleteAccount',
      icon: 'delete',
      title: t('privacy.row.deleteAccount'),
      onPress: props.onDeleteAccount,
    },
    { id: 'help', icon: 'help', title: t('common.helpAndContact'), onPress: props.onHelp },
  ];
  const grey = { color: theme.colors.onSurfaceVariant, textAlign: 'auto' } as const;
  return (
    <View
      testID="restricted.page"
      style={{
        flex: 1,
        backgroundColor: theme.colors.surface,
        paddingTop: top + theme.space['6'],
        paddingBottom: bottom + theme.space['4'],
      }}
    >
      <ScrollView
        testID="restricted.content"
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: theme.space['6'] }}
      >
        <View style={{ paddingHorizontal: gutter, gap: theme.space['2'] }}>
          <PageHeadline
            text={
              props.status === 'suspended'
                ? t('restricted.suspended.title')
                : t('restricted.closed.title')
            }
          />
          {/* The two grey lines follow each other with no gap, as the boards draw them. */}
          <View>
            {detail === null ? null : (
              <AppText role="secondary" style={grey} testID="restricted.detail">
                {detail}
              </AppText>
            )}
            <AppText role="secondary" style={grey} testID="restricted.tripsCancelled">
              {t('restricted.tripsCancelled')}
            </AppText>
          </View>
        </View>
        {/* ListRow's own 16 dp and these 8 put the icons on the page's 24 dp margin. */}
        <View testID="restricted.rows" style={{ paddingHorizontal: theme.space['2'] }}>
          {rows.map((row, index) => (
            <Fragment key={row.id}>
              {index === 0 ? null : (
                <View
                  testID={`restricted.divider.${String(index)}`}
                  style={{
                    height: 1,
                    marginHorizontal: theme.space['4'],
                    backgroundColor: theme.colors.outlineVariant,
                  }}
                />
              )}
              <ListRow
                title={row.title}
                leading={<AppIcon name={row.icon} testID={`restricted.${row.id}.icon`} />}
                onPress={row.onPress}
                testID={`restricted.${row.id}`}
              />
            </Fragment>
          ))}
        </View>
      </ScrollView>
      <View
        testID="restricted.signOutBox"
        style={{ alignSelf: 'stretch', paddingHorizontal: gutter, paddingTop: theme.space['3'] }}
      >
        <AppButton
          variant="tertiary"
          label={t('common.signOut')}
          onPress={props.onSignOut}
          testID="restricted.signOut"
        />
      </View>
    </View>
  );
}
