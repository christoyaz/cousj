// What the wallet's three pages share: the page chrome with S-LOAD, S-ERR and the flag's leaving, the TEST MODE
// banner (05 §5.I) and one movement's line.
import type { WalletEntry } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { Redirect, useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { formatDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppText, ErrorState, Skeleton, StatusStrip } from '../../../ui';
import { OfflineNotice } from '../../connection';
import { ListPageFrame } from '../../safety';
import { kindKey, signedUsd, weekOf } from '../format';
import type { WalletPage } from '../queries';

export function TestModeBanner() {
  const { t } = useTranslation();
  return <StatusStrip kind="test" text={t('wallet.testBanner')} testID="wallet-test-mode" />;
}

export interface WalletFrameProps<T> {
  title: string;
  testID: string;
  /** This screen's id, for errors.unknown (05 §4.4). */
  reference: string;
  page: WalletPage<T>;
  children: (data: T) => ReactNode;
}

export function WalletFrame<T>({ title, testID, reference, page, children }: WalletFrameProps<T>) {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  if (page.off) return <Redirect href="/" />;
  const { state } = page;
  const message = errorText({ code: 'unknown' }, reference);
  return (
    <ListPageFrame
      title={title}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      testID={testID}
    >
      <OfflineNotice loaded={state.status === 'ready'} />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: tokens.layout.gutter,
          paddingVertical: theme.space['4'],
          gap: theme.space['3'],
        }}
      >
        <TestModeBanner />
        {state.status === 'loading' ? (
          <Skeleton screen={title} rows={4} testID={`${testID}-loading`} />
        ) : state.status === 'error' ? (
          <ErrorState
            text={t(message.key, message.params)}
            onRetry={page.retry}
            onHelp={() => router.push('/help')}
            retrying={state.retrying}
            testID={`${testID}-error`}
          />
        ) : (
          <>
            {state.stale ? (
              <ErrorState
                loaded
                onRetry={page.retry}
                retrying={state.retrying}
                testID={`${testID}-stale`}
              />
            ) : null}
            {children(state.data)}
          </>
        )}
      </ScrollView>
    </ListPageFrame>
  );
}

/** One line that is read as a whole: what it is, then the amount, then anything more. */
export function Line({
  title,
  amount,
  note,
  ink,
}: {
  title: string;
  amount: string;
  note?: string;
  ink?: string;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const label = [title, amount, note].filter((part) => part !== undefined).join(', ');
  return (
    <View accessible accessibilityLabel={label} style={{ paddingVertical: theme.space['2'] }}>
      <View style={{ flexDirection: 'row', gap: theme.space['2'] }}>
        <AppText role="body" style={{ flex: 1, color: theme.colors.onSurface }}>
          {title}
        </AppText>
        <AppText role="body" style={{ color: ink ?? theme.colors.onSurface }}>
          {amount}
        </AppText>
      </View>
      {note === undefined ? null : (
        <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('wallet.note', { note })}
        </AppText>
      )}
    </View>
  );
}

/** Movements under a heading per Beirut week, newest first as the server sends them. */
export function Entries({ items }: { items: WalletEntry[] }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const weeks: { label: string; items: WalletEntry[] }[] = [];
  for (const item of items) {
    const label = t('wallet.week', { date: formatDate(weekOf(new Date(item.at))) });
    const last = weeks.at(-1);
    if (last?.label === label) last.items.push(item);
    else weeks.push({ label, items: [item] });
  }
  return weeks.map((week) => (
    <View key={week.label}>
      <AppText
        role="sectionTitle"
        accessibilityRole="header"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {week.label}
      </AppText>
      {week.items.map((item) => (
        <Line
          key={item.id}
          title={t(kindKey(item.kind, item.amountMinor))}
          amount={t('wallet.amount', { value: signedUsd(item.amountMinor) })}
          note={formatDate(new Date(item.at))}
          ink={item.amountMinor > 0 ? theme.colors.success : undefined}
        />
      ))}
    </View>
  ));
}
