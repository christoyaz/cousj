// ChatsList (05 M14, S0-119): the Chats tab's body as a pure screen, so the route (ChatsScreen) only fetches
// and navigates. Loading: 07 §5.11's placeholder rows. Error: the sentence and "Try again". Ready with no
// thread: the empty line with Find a ride. Otherwise
// Active then Past, a ConversationRow each, its time at the end of line 1: the clock today, "Yesterday", the
// weekday within the week, then the date (07 §8.4), as the inbox writes it. A tap hands the thread's id to the
// route. Test IDs follow 05 §4.8: `chats.empty`, and `chat-row-<id>` for a row.
import { tk } from '@cousj/i18n';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { calendarDaysBetween, formatDate, formatTime, formatWeekday } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppText, EmptyState, ErrorState, Skeleton } from '../../../ui';
import type { ChatSection } from '../chat-rows';
import { ConversationRow } from './ConversationRow';

export type { ChatRow, ChatSection } from '../chat-rows';

export type ChatsListState =
  | { kind: 'loading' }
  | { kind: 'error'; text: string; onRetry: () => void; onHelp: () => void; retrying?: boolean }
  | { kind: 'ready'; sections: readonly ChatSection[] };

export interface ChatsListProps {
  state: ChatsListState;
  /** The current instant: the time column. */
  now: Date;
  /** A tap on a row: the thread's id, and whether it is a trip group. */
  onOpen: (conversationId: string, group?: boolean) => void;
  /** Find a ride (→ M22 "Where to?") on the empty list; without it no button is drawn. */
  onFindRide?: () => void;
}

/** The weekday stands for a day within the week before today (07 §8.4); older rows take the date. */
const WEEK = 7;
const LOADING_ROWS = 4;
const SECTION_TITLE = {
  active: tk('chats.section.active'),
  past: tk('chats.section.past'),
} as const;

export function ChatsList({ state, now, onOpen, onFindRide }: ChatsListProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();

  // The shell's page padding for the states that are no list: 60 dp under the title bar, as the boards draw.
  const padded = {
    paddingTop: theme.space['9'] + theme.space['3'],
    paddingHorizontal: theme.space['4'],
  } as const;

  if (state.kind === 'loading') {
    return (
      <View testID="chats.loading" style={padded}>
        <Skeleton screen={t('chats.title')} rows={LOADING_ROWS} />
      </View>
    );
  }
  if (state.kind === 'error') {
    return (
      <View style={padded}>
        <ErrorState
          text={state.text}
          onRetry={state.onRetry}
          onHelp={state.onHelp}
          retrying={state.retrying}
        />
      </View>
    );
  }
  if (state.sections.length === 0) {
    return (
      <View style={padded}>
        {onFindRide === undefined ? (
          <EmptyState icon="tab.chats" text={t('chats.empty')} testID="chats.empty" />
        ) : (
          <EmptyState
            icon="tab.chats"
            text={t('chats.empty')}
            primary={{ label: t('common.findRide'), onPress: onFindRide }}
            testID="chats.empty"
          />
        )}
      </View>
    );
  }

  const timeOf = (at: Date): string => {
    const days = calendarDaysBetween(at, now);
    if (days <= 0) return formatTime(at);
    if (days === 1) return t('common.day.yesterday');
    return days < WEEK ? formatWeekday(at, 'short') : formatDate(at);
  };

  return (
    <View>
      {state.sections.map((section) => (
        <View key={section.kind}>
          <AppText
            role="cardTitle"
            accessibilityRole="header"
            style={{
              color: theme.colors.onSurface,
              paddingStart: theme.space['4'],
              paddingEnd: theme.space['4'],
              paddingTop: theme.space['4'],
              paddingBottom: theme.space['2'],
            }}
          >
            {t(SECTION_TITLE[section.kind])}
          </AppText>
          {section.rows.map((row) => (
            <ConversationRow
              key={row.id}
              name={row.name}
              verified={row.verified}
              photo={row.photo ?? null}
              time={timeOf(row.at)}
              message={row.message}
              mine={row.mine}
              unreadCount={row.unreadCount}
              readOnly={row.readOnly}
              people={row.people}
              onPress={() => (row.people ? onOpen(row.id, true) : onOpen(row.id))}
              testID={`chat-row-${row.id}`}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
