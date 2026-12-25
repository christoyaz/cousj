// M63b, Blocked members (05 M63: "blocked members (full name only, no mark) with Unblock"): one row per
// blocked member, the avatar and the full name, no Verified mark and no role, and an Unblock button named
// for its member ("Unblock Karim Haddad", whose visible label stays "Unblock"). The row being unblocked is
// busy and the others stay usable. Unblocking restores nothing (03 `unblock_user`): the cancelled trips
// stay cancelled, so the screen promises nothing more. States (05 §4.1): skeleton rows, the error form with
// Try again, and "You haven't blocked anyone.". A pure screen fed by props.
import { tokens } from '@cousj/design-tokens';
import { Fragment } from 'react';
import { ScrollView, View } from 'react-native';
import { useConnection } from '../../../lib/connection';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, Avatar, Divider, EmptyState, ErrorState, Skeleton } from '../../../ui';
import type { BlockedMember } from '../types';
import { OfflineReason } from '../../connection';

export type BlockedMembersState =
  | { status: 'loading' }
  | { status: 'error'; retrying?: boolean }
  | { status: 'ready'; members: readonly BlockedMember[] };

export interface BlockedMembersScreenProps {
  state: BlockedMembersState;
  /** `unblock_user(id)`; the caller lists in `unblockingIds` each member whose call runs. */
  onUnblock: (id: string) => void;
  onRetry: () => void;
  /** Get help under the error: opens the help screen (M67). */
  onHelp: () => void;
  /** The members being unblocked: each such row's button is busy and disabled. */
  unblockingIds?: readonly string[];
}

export function BlockedMembersScreen({
  state,
  onUnblock,
  onRetry,
  onHelp,
  unblockingIds = [],
}: BlockedMembersScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { offline } = useConnection();
  const page = {
    flexGrow: 1,
    padding: tokens.layout.gutter,
    backgroundColor: theme.colors.background,
  };
  if (state.status === 'loading') {
    return (
      <View testID="blocked-members" style={page}>
        <Skeleton screen={t('profile.row.blocked')} rows={3} />
      </View>
    );
  }
  if (state.status === 'error') {
    return (
      <View testID="blocked-members" style={page}>
        <ErrorState
          text={t('profile.blocked.error')}
          onRetry={onRetry}
          onHelp={onHelp}
          retrying={state.retrying}
        />
      </View>
    );
  }
  if (state.members.length === 0) {
    return (
      <View testID="blocked-members" style={[page, { justifyContent: 'center' }]}>
        <EmptyState icon="block" text={t('profile.blocked.empty')} testID="blocked-members.empty" />
      </View>
    );
  }
  return (
    <ScrollView
      testID="blocked-members"
      style={{ backgroundColor: theme.colors.background }}
      contentContainerStyle={{ paddingVertical: theme.space['2'] }}
    >
      <OfflineReason />
      <View accessibilityRole="list" style={{ backgroundColor: theme.colors.surface }}>
        {state.members.map((member, index) => (
          <Fragment key={member.id}>
            {index === 0 ? null : <Divider />}
            <View
              role="listitem"
              testID={`blocked-member-${member.id}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space['3'],
                minHeight: theme.size.touchMin,
                paddingVertical: theme.space['2'],
                paddingHorizontal: tokens.layout.gutter,
              }}
            >
              <Avatar name={member.fullName} />
              <View style={{ flex: 1 }}>
                <AppText role="cardTitle" style={{ color: theme.colors.onSurface }}>
                  {member.fullName}
                </AppText>
              </View>
              <AppButton
                variant="tertiary"
                label={t('profile.blocked.unblock')}
                accessibilityLabel={t('profile.blocked.unblock.a11y', { name: member.fullName })}
                loading={unblockingIds.includes(member.id)}
                disabled={offline}
                onPress={() => {
                  onUnblock(member.id);
                }}
                testID={`unblock-${member.id}`}
              />
            </View>
          </Fragment>
        ))}
      </View>
    </ScrollView>
  );
}
