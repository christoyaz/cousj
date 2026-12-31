// M43, the notifications inbox (05 M43, S0-121; the S10-Inbox board), as a pure screen: the route (B25's
// shell part) fetches with `list_notifications`, holds the rows as they were when the inbox opened, and
// navigates. Today, then Earlier, in Beirut calendar days; each row's words from its type's key and its ctx
// (inbox-text.ts); the time at the row's end: the clock today, "Yesterday", the weekday within the week, then
// the date (07 §8.4). No "Mark all as read": the screen calls `onSeen` once, the first time its rows (or its
// empty state) show, and the route marks everything read (`mark_notifications_read('all')`); the rows that
// were new keep their dot for this visit. A tap hands notificationRoute's answer (05 §11) to the route,
// which navigates or, for an invalid one, shows M68; the screen never navigates. The empty state has no
// action (07 §5.11). The app bar and its title are the route's.
import { useEffect, useRef, type ReactElement } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { LinkResult } from '../../../lib/links';
import { notificationRoute } from '../../../lib/notification-route';
import { calendarDaysBetween, formatDate, formatTime, formatWeekday } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppText, EmptyState, ErrorState, NotificationRow, Skeleton } from '../../../ui';
import { inboxText, type NotificationCtx } from '../inbox-text';

/**
 * One row of `list_notifications` (02 §6.6.1) as the screen draws it: dates as `Date`, a ctx of plain values.
 * Not @cousj/api-client's `InboxNotification` (ISO strings, unknown ctx): the route maps one to the other.
 */
export interface InboxRow {
  id: string;
  type: string;
  ctx: NotificationCtx;
  createdAt: Date;
  /** `read_at` as fetched when the inbox opened: null shows the row as new for this visit. */
  readAt: Date | null;
}

export type InboxState =
  | { kind: 'loading' }
  | { kind: 'error'; text: string; onRetry: () => void; retrying?: boolean }
  | { kind: 'ready'; notifications: readonly InboxRow[]; older?: OlderPages };

/** The rows before the newest page (lane review, 15 Dec 2026): asked for as the list nears its end. */
export interface OlderPages {
  /** Older rows remain on the server. */
  hasMore: boolean;
  /** An older page is on its way: a placeholder row shows under the rows. */
  loading: boolean;
  /** The last older page's error, mapped (05 §4.4): shown under the rows, which stay, with Try again. */
  errorText: string | null;
  /** Asks for the next older page. */
  onLoad: () => void;
}

export interface InboxScreenProps {
  state: InboxState;
  /** The current instant: Today and Earlier, and the time column. */
  now: Date;
  /** `campus_id` → `code`, from the campuses table. */
  campusCodes: ReadonlyMap<string, string>;
  /** Called once, the first time the rows or the empty state show: the route marks everything read. */
  onSeen: () => void;
  /** Opens Help & contact (M67), from the error's "Get help". */
  onHelp: () => void;
  /** A tap on a row: notificationRoute's answer for its type and ctx. */
  onOpen: (destination: LinkResult) => void;
}

/** The weekday stands for a day within the week before today (07 §8.4); older rows take the date. */
const WEEK = 7;
/** Placeholder rows while the first page loads. */
const LOADING_ROWS = 4;

type Item =
  | { kind: 'header'; key: string; label: string }
  | { kind: 'row'; key: string; notification: InboxRow; today: boolean };

export function InboxScreen({ state, now, campusCodes, onSeen, onOpen, onHelp }: InboxScreenProps) {
  const theme = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const { t } = useTranslation();
  const seen = useRef(false);
  const ready = state.kind === 'ready';

  useEffect(() => {
    if (ready && !seen.current) {
      seen.current = true;
      onSeen();
    }
  }, [ready, onSeen]);

  const page = { flex: 1, backgroundColor: theme.colors.surface };
  if (state.kind === 'loading') {
    return (
      <View style={[page, { padding: theme.space['4'] }]}>
        <Skeleton screen={t('notifications.title')} rows={LOADING_ROWS} />
      </View>
    );
  }
  if (state.kind === 'error') {
    return (
      <View style={[page, { justifyContent: 'center', padding: theme.space['4'] }]}>
        <ErrorState
          text={state.text}
          onRetry={state.onRetry}
          retrying={state.retrying}
          onHelp={onHelp}
        />
      </View>
    );
  }
  if (state.notifications.length === 0) {
    return (
      <View style={[page, { justifyContent: 'center', padding: theme.space['4'] }]}>
        <EmptyState icon="inbox" text={t('notifications.empty')} />
      </View>
    );
  }

  const timeOf = (at: Date): string => {
    const days = calendarDaysBetween(at, now);
    if (days <= 0) return formatTime(at);
    if (days === 1) return t('common.day.yesterday');
    return days < WEEK ? formatWeekday(at, 'short') : formatDate(at);
  };
  const rows = state.notifications.map((notification) => ({
    kind: 'row' as const,
    key: notification.id,
    notification,
    today: calendarDaysBetween(notification.createdAt, now) <= 0,
  }));
  const todays = rows.filter((row) => row.today);
  const earlier = rows.filter((row) => !row.today);
  const items: Item[] = [
    ...(todays.length > 0
      ? [{ kind: 'header' as const, key: 'today', label: t('common.day.today') }, ...todays]
      : []),
    ...(earlier.length > 0
      ? [
          { kind: 'header' as const, key: 'earlier', label: t('notifications.section.earlier') },
          ...earlier,
        ]
      : []),
  ];

  const { older } = state;
  let footer: ReactElement | null = null;
  if (older?.errorText != null) {
    footer = (
      <View style={{ padding: theme.space['4'] }}>
        <ErrorState text={older.errorText} onRetry={older.onLoad} onHelp={onHelp} />
      </View>
    );
  } else if (older?.loading === true) {
    footer = (
      <View testID="inbox.older.loading" style={{ padding: theme.space['4'] }}>
        <Skeleton screen={t('notifications.title')} rows={1} />
      </View>
    );
  }

  return (
    <FlatList
      testID="inbox.list"
      style={page}
      contentContainerStyle={{ paddingBottom: bottom }}
      data={items}
      keyExtractor={(item) => item.key}
      // Older pages: one at a time, never after a failure (Try again asks again), never past the last.
      onEndReached={() => {
        if (older?.hasMore === true && !older.loading && older.errorText === null) older.onLoad();
      }}
      onEndReachedThreshold={0.5}
      ListFooterComponent={footer}
      renderItem={({ item }) => {
        if (item.kind === 'header') {
          return (
            <AppText
              role="sectionTitle"
              style={{
                color: theme.colors.onSurfaceVariant,
                paddingStart: theme.space['4'],
                paddingEnd: theme.space['4'],
                paddingTop: theme.space['6'],
                paddingBottom: theme.space['2'],
              }}
            >
              {item.label}
            </AppText>
          );
        }
        const { notification } = item;
        const words = inboxText(t, notification.type, notification.ctx, campusCodes);
        return (
          <NotificationRow
            {...words}
            time={timeOf(notification.createdAt)}
            unread={notification.readAt === null}
            onPress={() => onOpen(notificationRoute(notification.type, notification.ctx))}
            testID={`notification-${notification.id}`}
          />
        );
      }}
    />
  );
}
