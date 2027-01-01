// M43's route (05 M43, §3.2 `(app)/notifications`; B25): what the route file re-exports. It reads the newest
// page with useInbox (queries.ts) and gives the pure InboxScreen its state under the bar (Back, named "Back",
// and the title; 07 §5.12). Opening the inbox reads it (S0-121): the mark is asked for at once, and useInbox
// sends it once the page has answered, or when the inbox closes first. A tapped row's notificationRoute answer
// (05 §11) is navigated to; a row that leads to the inbox itself (a type the app does not know) leaves it as
// it is; a row that leads nowhere valid shows M68 under the bar, over the rows (kept mounted: their scroll place
// stays), whose Back (and Android's) returns to them. A failed read
// is the error state with Try again and Get help (M67). Older pages load as the list nears its end (loadOlder);
// a failed one shows under the rows with Try again (lane review, 15 Dec 2026). The campus codes of the rows' second
// line come from the campuses table; while that read is out or failed, the line is left out, as for a campus not
// in the list, and the rows show all the same.
// M32 (a changed trip) and M40 (arrival, no-show, contest) are asked for through the route's `sheet` parameter
// (openRoute).
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { InboxNotification } from '@cousj/api-client';
import { errorText } from '../../../lib/errors';
import type { LinkResult } from '../../../lib/links';
import { openRoute } from '../../../lib/notification-route';
import { getSupabase } from '../../../lib/supabase';
import { useAppTheme } from '../../../theme/theme';
import { AppIconButton, AppText, useSmallBarMinHeight } from '../../../ui';
import { NotFoundScreen } from '../../boot';
import { useActiveCampuses } from '../../campuses';
import type { NotificationCtx } from '../inbox-text';
import { useInbox } from '../queries';
import { InboxScreen, type InboxRow, type InboxState } from './InboxScreen';
import { OfflineNotice } from '../../connection';

/** The reference errors.unknown shows (as RestrictedRoute's): the time the inbox opened, in base 36. */
const errorRef = () => Date.now().toString(36).toUpperCase();

/** A ctx of plain values: what the inbox text reads; anything else in it is dropped. */
function plainCtx(ctx: Readonly<Record<string, unknown>>): NotificationCtx {
  const plain: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(ctx)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      plain[key] = value;
    }
  }
  return plain;
}

function toRow(notification: InboxNotification): InboxRow {
  return {
    id: notification.id,
    type: notification.type,
    ctx: plainCtx(notification.ctx),
    createdAt: new Date(notification.createdAt),
    readAt: notification.readAt === null ? null : new Date(notification.readAt),
  };
}

export function InboxRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const barMinHeight = useSmallBarMinHeight();
  const client = useMemo(() => getSupabase(), []);
  const inbox = useInbox(client);
  const { state, markAllSeen } = inbox;
  const [ref] = useState(errorRef);
  const [nowhere, setNowhere] = useState(false);
  const { query: campuses } = useActiveCampuses();
  const campusCodes = useMemo(
    () => new Map(campuses.status === 'ready' ? campuses.campuses.map((c) => [c.id, c.code]) : []),
    [campuses],
  );

  useEffect(() => {
    markAllSeen();
  }, [markAllSeen]);

  // Over M68, Android's own Back does what the bar's Back does: it returns to the rows, not out of the inbox.
  useEffect(() => {
    if (!nowhere) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setNowhere(false);
      return true;
    });
    return () => subscription.remove();
  }, [nowhere]);

  // Only the rows are worth keeping between renders; the rest is cheap.
  const rows = useMemo(
    () => (state.kind === 'ready' ? state.notifications.map(toRow) : null),
    [state],
  );
  let screenState: InboxState;
  if (state.kind === 'error') {
    const message = errorText(state.error, ref);
    screenState = {
      kind: 'error',
      text: t(message.key, message.params),
      onRetry: () => inbox.retry(),
      retrying: state.retrying,
    };
  } else {
    if (rows === null || state.kind !== 'ready') {
      screenState = { kind: 'loading' };
    } else {
      const olderError = state.olderError === null ? null : errorText(state.olderError, ref);
      screenState = {
        kind: 'ready',
        notifications: rows,
        older: {
          hasMore: state.hasMore,
          loading: state.loadingOlder,
          errorText: olderError === null ? null : t(olderError.key, olderError.params),
          onLoad: () => inbox.loadOlder(),
        },
      };
    }
  }

  const open = (destination: LinkResult) => {
    if (destination.kind !== 'route') {
      setNowhere(true);
      return;
    }
    if (destination.route.pathname === '/notifications') return;
    router.push(openRoute(destination));
  };

  return (
    <View testID="inbox.route" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        style={{
          paddingTop: top,
          minHeight: barMinHeight,
          paddingHorizontal: theme.space['1'],
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space['1'],
        }}
      >
        <AppIconButton
          icon="back"
          accessibilityLabel={t('common.back')}
          onPress={() => {
            if (nowhere) setNowhere(false);
            else if (router.canGoBack()) router.back();
            else router.replace('/');
          }}
          testID="inbox.back"
        />
        {/* Navy on Android, the label colour on the iPhone (07 §5.12, S0-62). */}
        <AppText
          role="screenTitle"
          style={{
            flex: 1,
            color: Platform.OS === 'ios' ? theme.colors.onSurface : theme.colors.primary,
          }}
        >
          {t('notifications.title')}
        </AppText>
      </View>
      <OfflineNotice loaded={state.kind === 'ready'} />
      {/* The rows stay mounted under M68, so Back finds the list, with its scroll place
          (05 M43). M68 covers them and hides them from a screen reader. */}
      <View style={{ flex: 1 }}>
        <View
          style={{ flex: 1 }}
          accessibilityElementsHidden={nowhere}
          importantForAccessibility={nowhere ? 'no-hide-descendants' : 'auto'}
        >
          <InboxScreen
            state={screenState}
            now={new Date()}
            campusCodes={campusCodes}
            onSeen={markAllSeen}
            onOpen={open}
            onHelp={() => router.push('/help')}
          />
        </View>
        {nowhere ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.surface }]}>
            <NotFoundScreen onGoHome={() => router.replace('/')} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
