// M14 Chats (05 §3.3, B25 the shell; B35 part 3b the list): the large title, then what the chat database
// holds: useChats() reads list_conversations and ChatsList draws Active then Past, or the empty line of
// S0-119, or the placeholder and the error. The page is the shell's (TabShell: the scroll view that lets
// iOS's large title collapse, the white `surface`), with the list inside it; TabShell itself takes no
// children, so its few lines are kept here. The rows run the full width (they pad themselves); the empty,
// loading and error states take TabShell's padding in ChatsList. The tab reads again when it regains focus. A tap opens the thread at M42's route (05 §3.2,
// `(app)/chat/[conversationId]`, which part 3c adds).
import { tabHeader } from '../../shell';
import { BellButton, useHomeBell } from '../../home';
import { Stack, useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';
import { ScrollView } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useReadAgain } from '../../../lib/app-active';
import { useConnection } from '../../../lib/connection';
import { errorText } from '../../../lib/errors';
import { ErrorState } from '../../../ui';
import { useAppTheme } from '../../../theme/theme';
import { chatSections } from '../chat-rows';
import { useGroupChats } from '../group-queries';
import { ChatsList, type ChatsListState } from '../components/ChatsList';
import { useChats } from '../queries';
import { OfflineNotice } from '../../connection';

/** The code errors.unknown shows: the page's ID, the one reference this page has to give help. */
const REF = 'M14';

export function ChatsScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const { t } = useTranslation();
  const unread = useHomeBell();
  const chats = useChats();
  const { query, retry } = chats;
  const { groups, refresh: refreshGroups } = useGroupChats();
  const { refresh: refreshChats } = chats;
  const refresh = useCallback(() => {
    refreshChats();
    refreshGroups();
  }, [refreshChats, refreshGroups]);
  const { offline } = useConnection();

  // And on a new notification or a return to the app (05 §8).
  useReadAgain(refresh);

  // The tab stays mounted while another is in front: read again each time it comes back (not on the first
  // focus, which the mount's own read covers).
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else refresh();
    }, [refresh]),
  );

  const state = useMemo<ChatsListState>(() => {
    if (query.status === 'loading') return { kind: 'loading' };
    if (query.status === 'error') {
      const { key, params } = errorText(query.error, REF);
      return {
        kind: 'error',
        text: t(key, params),
        onRetry: retry,
        onHelp: () => router.push('/help'),
        retrying: query.retrying,
      };
    }
    return { kind: 'ready', sections: chatSections(query.conversations, t, groups) };
  }, [query, retry, router, t, groups]);

  return (
    <>
      <Stack.Screen
        options={tabHeader(t('chats.title'), () => (
          <BellButton count={unread} onOpen={() => router.push('/notifications')} />
        ))}
      />
      <ScrollView
        testID="chats"
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: theme.colors.surface }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingBottom: theme.space['4'],
        }}
      >
        <OfflineNotice loaded={query.status === 'ready'} />
        {!offline && query.status === 'ready' && query.stale !== undefined ? (
          <ErrorState loaded onRetry={retry} retrying={query.stale.retrying} testID="chats.stale" />
        ) : null}
        <ChatsList
          state={state}
          now={new Date()}
          onOpen={(id, group) => router.push(`/chat/${id}${group ? '?kind=group' : ''}` as Href)}
          onFindRide={() => router.push('/find')}
        />
      </ScrollView>
    </>
  );
}
