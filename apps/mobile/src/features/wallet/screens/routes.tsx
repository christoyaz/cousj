// The routes of M51 Wallet, M54 Held amounts and M55 History (05 §3.2 `(app)/wallet/*`; S0-132), behind
// features.wallet. Top up and Withdraw are not built: the wallet is filled with test money by the server.
import { tokens } from '@cousj/design-tokens';
import { Redirect, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, StatusStrip } from '../../../ui';
import { usd } from '../../cost-share';
import { useWalletHistory, useWalletHolds, useWalletOverview, type Overview } from '../queries';
import { Entries, Line, WalletFrame } from './parts';

/** How many movements the first page of the wallet shows; History has the rest. */
const RECENT = 3;

function Balance({ overview }: { overview: Overview }) {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { summary, entries } = overview;
  if (!summary.eligible) return <Redirect href="/" />;
  const balance = t('wallet.amount', {
    value: `$${usd(summary.availableMinor + summary.heldMinor)}`,
  });
  const held = t('wallet.held', { value: `$${usd(summary.heldMinor)}` });
  const onCard = { color: theme.colors.onPrimary };
  return (
    <>
      <View
        style={{
          backgroundColor: theme.colors.primary,
          borderRadius: theme.radius.lg,
          padding: theme.space['4'],
          gap: theme.space['2'],
        }}
      >
        <View accessible accessibilityLabel={t('wallet.balance.a11y', { value: balance })}>
          <AppText role="secondary" style={onCard}>
            {t('wallet.balance')}
          </AppText>
          <AppText role="screenTitle" style={onCard}>
            {balance}
          </AppText>
        </View>
        {summary.heldMinor > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={held}
            onPress={() => router.push('/wallet/holds')}
            style={{ minHeight: tokens.size.touchMin, justifyContent: 'center' }}
          >
            <AppText role="secondary" style={onCard}>
              {held}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {summary.paidRides ? null : (
        <StatusStrip kind="neutral" icon="status.info" text={t('wallet.paused')} />
      )}
      <AppButton
        label={t('wallet.history')}
        variant="secondary"
        onPress={() => router.push('/wallet/history')}
      />
      <Entries items={entries.slice(0, RECENT)} />
    </>
  );
}

export function WalletRoute() {
  const { t } = useTranslation();
  const page = useWalletOverview();
  return (
    <WalletFrame title={t('wallet.title')} testID="wallet" reference="M51" page={page}>
      {(overview) => <Balance overview={overview} />}
    </WalletFrame>
  );
}

export function HoldsRoute() {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const page = useWalletHolds();
  return (
    <WalletFrame title={t('wallet.holds.title')} testID="wallet-holds" reference="M54" page={page}>
      {(holds) =>
        holds.length === 0 ? (
          <AppText role="body" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('wallet.holds.empty')}
          </AppText>
        ) : (
          holds.map((hold) => {
            const at = new Date(hold.departureAt);
            const when = { day: formatDate(at), time: formatTime(at) };
            return (
              <Line
                key={hold.bookingId}
                title={
                  hold.driverName === null
                    ? t('wallet.holds.row', when)
                    : t('wallet.holds.rowWith', { ...when, name: hold.driverName })
                }
                amount={t('wallet.amount', { value: `$${usd(hold.amountMinor)}` })}
                note={hold.disputed ? t('wallet.holds.review') : undefined}
              />
            );
          })
        )
      }
    </WalletFrame>
  );
}

export function HistoryRoute() {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const page = useWalletHistory();
  return (
    <WalletFrame title={t('wallet.history')} testID="wallet-history" reference="M55" page={page}>
      {(items) => (
        <>
          {items.length === 0 ? (
            <AppText role="body" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('wallet.history.empty')}
            </AppText>
          ) : (
            <Entries items={items} />
          )}
          {page.moreFailed ? <StatusStrip kind="error" text={t('wallet.history.failed')} /> : null}
          {page.more ? (
            <AppButton
              label={t('wallet.history.more')}
              variant="secondary"
              loading={page.loadingMore}
              onPress={page.loadMore}
            />
          ) : null}
        </>
      )}
    </WalletFrame>
  );
}
