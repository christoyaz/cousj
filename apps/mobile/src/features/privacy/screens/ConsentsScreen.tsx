// M59, Consents (05 M59; the S11-Privacy board's Consents phone; 08 §20.9): a pure screen. One row per purpose,
// in the server's order, each one button named by its title and its state (ListRow reads both): the charter
// "Accepted v1 · <date>" and the privacy notice "Read v1 · <date>", which open their text; location for pins
// and notifications given, withdrawn or not given; live location "Needed to offer rides" with when it was given
// or withdrawn. A given location or live-location consent is withdrawn after a ConfirmSheet that says what it
// costs (withdrawing stays as easy as giving, 08 §20.3 Art. 7(3)); notifications, and location not given, open
// the phone's settings, since an app cannot change its own permission (05 M59's Accept); live location not
// given is asked when the member offers a ride (B28, B38a), so its row is disabled. The OS permission states
// (05 M59) join the rows once the app reads them (expo-location, expo-notifications: B27, B25). The wallet
// terms (X6) show only while the server lists them. S-LOAD and S-ERR as 05 §4.1. What each action does is
// the caller's.
import type { Consent } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConnection } from '../../../lib/connection';
import { formatRecordDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppText, ConfirmSheet, ErrorState, ListRow, Skeleton, AppIcon } from '../../../ui';
import { OfflineNotice } from '../../connection/OfflineNotice';
import { PrivacyBar } from '../components/PrivacyBar';

export type ConsentsState =
  | { status: 'loading' }
  | { status: 'error'; /** The mapped message, already translated. */ text: string }
  | {
      status: 'ready';
      consents: Consent[];
      /** The latest read failed: these are the rows read before (05 §4.1 S-ERR with data). */
      stale?: boolean;
    };

/** Where a row leads: a legal text, or the phone's settings. */
export type ConsentDestination = 'charter' | 'privacy_notice' | 'settings';

export interface ConsentsScreenProps {
  state: ConsentsState;
  /** The purpose whose withdrawal is running, if any: its sheet shows busy. */
  busy: Consent['purpose'] | null;
  onOpen: (destination: ConsentDestination) => void;
  /** Called once the member confirmed on the sheet. */
  onWithdraw: (consent: Consent) => void;
  onBack: () => void;
  onRetry: () => void;
  /** True while that retry runs: the error's "Try again" is busy (07 §5.11). */
  retrying?: boolean;
  /** "Get help" on the error state opens M67 (05 §4.1; B26). */
  onHelp: () => void;
}

/** The withdrawal sheets: the two consents a member withdraws here. */
const SHEETS = {
  location_pin: {
    title: tk('privacy.consents.withdraw.pins.title'),
    body: tk('privacy.consents.withdraw.pins.body'),
    confirm: tk('privacy.consents.withdraw.pins.confirm'),
  },
  live_location: {
    title: tk('privacy.consents.withdraw.live.title'),
    body: tk('privacy.consents.withdraw.live.body'),
    confirm: tk('privacy.consents.withdraw.live.confirm'),
  },
} as const;

type Withdrawable = keyof typeof SHEETS;

const TITLES = {
  charter: tk('legal.charter.title'),
  privacy_notice: tk('legal.doc.privacy_notice'),
  location_pin: tk('privacy.consents.locationPins'),
  live_location: tk('privacy.consents.live'),
  notifications: tk('privacy.consents.notifications'),
  wallet_terms: tk('privacy.consents.wallet'),
} as const;

const ICONS = {
  charter: 'consent.charter',
  privacy_notice: 'consent.notice',
  location_pin: 'spot',
  live_location: 'live',
  notifications: 'inbox',
  wallet_terms: 'wallet',
} as const;

/** "1" from "charter@v1": the number the member reads. */
function shortVersion(version: string): string {
  const at = version.lastIndexOf('@v');
  return at === -1 ? version : version.slice(at + 2);
}

export function ConsentsScreen({
  state,
  busy,
  onOpen,
  onWithdraw,
  onBack,
  onRetry,
  retrying = false,
  onHelp,
}: ConsentsScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const { offline } = useConnection();
  const [asking, setAsking] = useState<Consent | null>(null);
  const title = t('privacy.consents.title');
  // The sheet closes once its withdrawal has run (busy back to null), whatever the answer.
  const ran = useRef(busy);
  useEffect(() => {
    if (ran.current !== null && busy === null) setAsking(null);
    ran.current = busy;
  }, [busy]);

  const supporting = (c: Consent): string => {
    const date = c.at === null ? '' : formatRecordDate(new Date(c.at));
    const version = c.version === null ? '' : shortVersion(c.version);
    switch (c.purpose) {
      case 'charter':
        return c.state === 'granted'
          ? t('privacy.consents.accepted', { version, date })
          : t('privacy.consents.notAccepted');
      case 'privacy_notice':
        return c.state === 'granted'
          ? t('privacy.consents.read', { version, date })
          : t('privacy.consents.notRead');
      case 'live_location':
        if (c.state === 'granted' && !c.upToDate && c.currentVersion !== null) {
          // A newer text is published: the grant stands, and Start trip asks again (05 M21).
          return t('privacy.consents.live.newer', {
            version,
            date,
            current: shortVersion(c.currentVersion),
          });
        }
        if (c.state === 'granted') return t('privacy.consents.live.given', { date });
        if (c.state === 'withdrawn') return t('privacy.consents.live.withdrawn', { date });
        return t('privacy.consents.live.notGiven');
      case 'location_pin':
        if (c.state === 'granted') return t('privacy.consents.given', { date });
        return c.state === 'withdrawn'
          ? t('privacy.consents.withdrawnSettings', { date })
          : t('privacy.consents.notGivenSettings');
      case 'notifications':
        if (c.state === 'granted') return t('privacy.consents.givenSettings', { date });
        return c.state === 'withdrawn'
          ? t('privacy.consents.withdrawnSettings', { date })
          : t('privacy.consents.notGivenSettings');
      case 'wallet_terms':
        return c.state === 'granted'
          ? t('privacy.consents.accepted', { version, date })
          : t('privacy.consents.notAccepted');
    }
  };

  const press = (c: Consent): (() => void) | null => {
    switch (c.purpose) {
      case 'charter':
        return () => onOpen('charter');
      case 'privacy_notice':
        return () => onOpen('privacy_notice');
      case 'location_pin':
        return c.state === 'granted' ? () => setAsking(c) : () => onOpen('settings');
      case 'live_location':
        return c.state === 'granted' ? () => setAsking(c) : null;
      case 'notifications':
        return () => onOpen('settings');
      case 'wallet_terms':
        return null;
    }
  };

  const sheet =
    asking !== null && asking.purpose in SHEETS ? SHEETS[asking.purpose as Withdrawable] : null;
  const open = sheet !== null;

  return (
    <View testID="privacy-consents" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={open}
        importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
      >
        <PrivacyBar title={title} onBack={onBack} testID="privacy-consents-bar" />
        <OfflineNotice loaded={state.status === 'ready'} />
        {state.status === 'ready' ? (
          <ScrollView
            contentContainerStyle={{
              paddingTop: theme.space['2'],
              paddingBottom: bottom + theme.space['6'],
            }}
          >
            {/* Offline, the offline strip above says it all: no retry then (05 §4.1 S-OFF). */}
            {!offline && state.stale === true ? (
              <View style={{ paddingHorizontal: tokens.layout.gutter }}>
                <ErrorState
                  loaded
                  onRetry={onRetry}
                  retrying={retrying}
                  testID="privacy-consents-refresh"
                />
              </View>
            ) : null}
            {state.consents.map((c) => {
              const action = press(c);
              return (
                <ListRow
                  key={c.purpose}
                  divider
                  title={t(TITLES[c.purpose])}
                  supporting={supporting(c)}
                  leading={
                    <AppIcon name={ICONS[c.purpose]} testID={`privacy-consent-icon-${c.purpose}`} />
                  }
                  onPress={action ?? (() => undefined)}
                  disabled={action === null}
                  testID={`privacy-consent-${c.purpose}`}
                />
              );
            })}
          </ScrollView>
        ) : (
          <View
            style={{
              flex: 1,
              paddingHorizontal: theme.space['4'],
              paddingTop: theme.space['2'],
              paddingBottom: bottom + theme.space['4'],
            }}
          >
            {state.status === 'loading' ? (
              <Skeleton screen={title} rows={5} testID="privacy-consents-loading" />
            ) : (
              <ErrorState
                text={state.text}
                onRetry={onRetry}
                retrying={retrying}
                onHelp={onHelp}
                testID="privacy-consents-error"
              />
            )}
          </View>
        )}
      </View>
      <ConfirmSheet
        visible={open}
        title={sheet === null ? '' : t(sheet.title)}
        body={sheet === null ? undefined : t(sheet.body)}
        confirm={{
          label: sheet === null ? '' : t(sheet.confirm),
          destructive: true,
          disabled: offline,
          busy: asking !== null && busy === asking.purpose,
          onPress: () => {
            if (asking !== null) onWithdraw(asking);
          },
        }}
        content={
          offline ? (
            <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('states.offline.short')}
            </AppText>
          ) : undefined
        }
        cancelLabel={t('common.cancel')}
        onCancel={() => setAsking(null)}
        testID="privacy-consents-withdraw"
      />
    </View>
  );
}
