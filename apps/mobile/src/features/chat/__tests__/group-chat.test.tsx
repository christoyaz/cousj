// The trip group chat (B92; 05 M71, M14; review-log X7-3): the group's rows in the Chats list and its screen,
// on the 1:1 chat's components, hook and screen. Off (features.group_chat) it draws nothing and calls no group
// RPC. The api-client's calls are fakes; the hook, the screens and the flag's read are the app's own.
// Fictitious personas only.
import en from '@cousj/i18n/en.json';
import type { Conversation, GroupConversation, Message } from '@cousj/schemas';
import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import safeArea from 'react-native-safe-area-context/jest/mock';
import { createI18n } from '../../../lib/i18n';
import { signalNotification } from '../../../lib/notification-signal';
import { getTabCounts, resetTabCounts } from '../../../lib/tab-count-store';
import { renderWithI18n } from '../../../test/render';
import { AppThemeProvider } from '../../../theme/AppThemeProvider';
import { chatSections } from '../chat-rows';
import { ChatsList } from '../components/ChatsList';
import { useConversation } from '../conversation-queries';
import { useGroupChats } from '../group-queries';
import { groupSource } from '../group-source';
import { ConversationRoute } from '../screens/ConversationRoute';
import type { ThreadSource } from '../thread-source';
import {
  clearWaitingSends,
  flushWaiting,
  keepWaiting,
  takeWaiting,
  waitingEpoch,
} from '../waiting-sends';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const GROUP = '3c000000-0000-4000-8000-000000000002';
const KEY = '3c000000-0000-4000-8000-0000000000d1';
const NEXT_KEY = '3c000000-0000-4000-8000-0000000000d2';
const ME = '3c000000-0000-4000-8000-0000000000e1';

const mockParams: Record<string, string> = {};
const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  dismissTo: jest.fn(),
  push: jest.fn(),
};
let mockFocused = true;
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
  useIsFocused: () => mockFocused,
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: ME } } } }),
      onAuthStateChange: () => undefined,
    },
  }),
}));

const mockFlag = jest.fn<unknown, unknown[]>();
const mockListGroups = jest.fn<unknown, unknown[]>();
const mockPage = jest.fn<unknown, unknown[]>();
const mockSend = jest.fn<unknown, unknown[]>();
const mockMark = jest.fn<unknown, unknown[]>();
const mockJoin = jest.fn<unknown, unknown[]>();
const mockLeave = jest.fn<unknown, unknown[]>();
const mockReport = jest.fn<unknown, unknown[]>();
const mockBlock = jest.fn<unknown, unknown[]>();
let mockRoster: { onRoster(id: string): void; onJoined(): void } | undefined;
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  getFeatureFlag: (...args: unknown[]) => mockFlag(...args),
  listGroupConversations: (...args: unknown[]) => mockListGroups(...args),
  listGroupMessages: (...args: unknown[]) => mockPage(...args),
  sendGroupMessage: (...args: unknown[]) => mockSend(...args),
  markGroupRead: (...args: unknown[]) => mockMark(...args),
  createReport: (...args: unknown[]) => mockReport(...args),
  blockUser: (...args: unknown[]) => mockBlock(...args),
  subscribeConversation: (_client: unknown, topic: string) => {
    mockJoin(topic);
    return { unsubscribe: () => mockLeave(topic) };
  },
  subscribeGroupRoster: (_client: unknown, _user: string, handlers: typeof mockRoster) => {
    mockRoster = handlers;
    return { unsubscribe: jest.fn() };
  },
}));

const karim = {
  id: '3c000000-0000-4000-8000-0000000000a1',
  firstName: 'Karim',
  lastName: 'Haddad',
  verified: true,
};
const maya = {
  id: '3c000000-0000-4000-8000-0000000000a2',
  firstName: 'Maya',
  lastName: 'Khoury',
  verified: false,
};

// Mon 28 Dec 2026, 07:30 in Beirut.
const group: GroupConversation = {
  id: GROUP,
  role: 'passenger',
  members: [karim, maya],
  topicKey: KEY,
  trip: {
    id: '3c000000-0000-4000-8000-0000000000b1',
    status: 'scheduled',
    direction: 'to_campus',
    campus: { id: '3c000000-0000-4000-8000-0000000000c1', code: 'CST', shortName: 'Sciences' },
    departureAt: '2026-12-28T05:30:00Z',
  },
  lastMessage: {
    kind: 'text',
    excerpt: 'See you all',
    quickReplyCode: null,
    removed: false,
    at: '2026-12-27T08:00:00Z',
    mine: false,
    sender: maya,
  },
  unreadCount: 1,
  state: 'open',
  openedAt: '2026-12-26T08:00:00Z',
  readOnlyAt: '2027-01-04T08:00:00Z',
  purgeAfter: '2027-02-03T08:00:00Z',
};

const line: Message = {
  id: 1,
  kind: 'text',
  body: 'See you all',
  quickReplyCode: null,
  removed: false,
  createdAt: '2026-12-27T08:00:00Z',
  mine: false,
  clientMsgId: null,
  sender: maya,
};

/** The tree renderWithI18n renders, for a rerender. */
async function appTree(ui: ReactElement) {
  const i18n = await createI18n(en);
  return (
    <SafeAreaProvider initialMetrics={safeArea.initialWindowMetrics}>
      <AppThemeProvider>
        <I18nextProvider i18n={i18n}>{ui}</I18nextProvider>
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}

const ok = <T,>(data: T) => Promise.resolve({ data, error: null });
const page = (topicKey = KEY) =>
  ok({ conversation: { ...group, topicKey }, messages: [line], hasMore: false });
const settle = () => act(() => jest.advanceTimersByTimeAsync(0));
const refused = (code: string, params: Record<string, string> = {}) =>
  Promise.resolve({ data: null, error: { code, params } });
const notFound = () => refused('not_found', { field: 'conversation_id' });
// What the group's calls answer with features.group_chat off.
const switchedOff = () =>
  refused('invalid_input', { field: 'conversation_id', rule: 'not_available' });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-27T09:00:00Z') });
  resetTabCounts();
  mockRoster = undefined;
  mockFocused = true;
  mockParams.conversationId = GROUP;
  mockParams.kind = 'group';
  mockFlag.mockImplementation(() => ok(true));
  mockListGroups.mockImplementation(() => ok([group]));
  mockPage.mockImplementation(() => page());
  mockSend.mockImplementation(() => ok({ messageId: 2, createdAt: '2026-12-27T09:00:00Z' }));
  mockMark.mockImplementation(() => ok({ readAt: '2026-12-27T09:00:00Z' }));
  mockReport.mockImplementation(() => ok({ reportId: '3c000000-0000-4000-8000-0000000000f2' }));
  mockBlock.mockImplementation(() => ok({ blocked: true }));
});

afterEach(async () => {
  await cleanup();
  clearWaitingSends();
  jest.useRealTimers();
});

describe('the group in the Chats list (M14)', () => {
  it('draws a row titled by its day and size, with the sender of the last line', async () => {
    const onOpen = jest.fn();
    await renderWithI18n(
      <ChatsList
        state={{
          kind: 'ready',
          sections: chatSections([], (k, p) => `${k}${JSON.stringify(p)}`, [group]),
        }}
        now={new Date()}
        onOpen={onOpen}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /chats\.group\.title/ }));
    expect(onOpen).toHaveBeenCalledWith(GROUP, true);
  });

  it('reads the groups and counts the unread one on the Chats badge', async () => {
    const { result } = await renderHook(() => useGroupChats());
    await settle();
    expect(result.current.groups).toEqual([group]);
    expect(getTabCounts().chats).toBe(1);
  });

  it('calls no group RPC with the flag off', async () => {
    mockFlag.mockImplementation(() => ok(false));
    const { result } = await renderHook(() => useGroupChats());
    await settle();
    expect(result.current.groups).toEqual([]);
    expect(mockListGroups).not.toHaveBeenCalled();
  });
});

describe('the group screen (M71)', () => {
  it('shows the title, the trip line and full names over the others’ bubbles, with no menu', async () => {
    await renderWithI18n(<ConversationRoute />);
    await settle();
    expect(screen.getByText("Monday's ride · 3 people")).toBeOnTheScreen();
    expect(screen.getByText('Tomorrow · To CST 07:30')).toBeOnTheScreen();
    // Over the bubble for the eye; the bubble's name says it to a screen reader.
    expect(screen.getByText('Maya Khoury', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(
      screen.getByRole('text', { name: /^Maya Khoury, 10:00: See you all/ }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
    expect(mockMark).toHaveBeenCalledWith(expect.anything(), GROUP, 1, expect.anything());
    expect(mockJoin).toHaveBeenCalledWith(KEY);
  });

  it('sends a line to the group', async () => {
    await renderWithI18n(<ConversationRoute />);
    await settle();
    await fireEvent.changeText(screen.getByLabelText('Message'), 'On the way');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await settle();
    expect(mockSend).toHaveBeenCalledWith(
      expect.anything(),
      GROUP,
      { body: 'On the way' },
      expect.any(String),
      expect.anything(),
    );
    expect(screen.getByText('On the way')).toBeOnTheScreen();
  });

  it('on roster_changed reads again and joins the new topic', async () => {
    await renderWithI18n(<ConversationRoute />);
    await settle();
    mockPage.mockImplementation(() => page(NEXT_KEY));
    await act(() => {
      mockRoster?.onRoster(GROUP);
    });
    await settle();
    expect(mockLeave).toHaveBeenCalledWith(KEY);
    expect(mockJoin).toHaveBeenLastCalledWith(NEXT_KEY);
  });

  it.each([
    ['the member was removed (not_found)', notFound],
    ['the flag went off (not_available)', switchedOff],
  ])('drops an open thread when a later read says %s', async (_why, answer) => {
    await renderWithI18n(<ConversationRoute />);
    await settle();
    mockPage.mockImplementation(answer);
    await act(() => {
      mockRoster?.onJoined();
    });
    await settle();
    expect(mockPage.mock.calls.length).toBeGreaterThan(1);
    expect(screen.queryByText("Monday's ride · 3 people")).toBeNull();
    expect(screen.queryByLabelText('Message')).toBeNull();
    expect(mockLeave).toHaveBeenCalledWith(KEY);
  });

  it('reads again on a new notification, so someone who joined shows', async () => {
    await renderWithI18n(<ConversationRoute />);
    await settle();
    const nour = { ...maya, id: '3c000000-0000-4000-8000-0000000000a3', firstName: 'Nour' };
    mockPage.mockImplementation(() =>
      ok({
        conversation: { ...group, members: [karim, maya, nour] },
        messages: [],
        hasMore: false,
      }),
    );
    await act(() => {
      signalNotification();
    });
    await settle();
    expect(screen.getByText("Monday's ride · 4 people")).toBeOnTheScreen();
  });

  it('reads again when the screen is back in front, so a rider who cancelled sees it gone', async () => {
    const view = await renderWithI18n(<ConversationRoute />);
    await settle();
    // To the trip screen: the booking is cancelled there, which tells only the driver.
    mockFocused = false;
    await view.rerender(await appTree(<ConversationRoute />));
    await settle();
    mockPage.mockImplementation(notFound);
    mockFocused = true;
    await view.rerender(await appTree(<ConversationRoute />));
    await settle();
    expect(screen.queryByText("Monday's ride · 3 people")).toBeNull();
    expect(screen.queryByLabelText('Message')).toBeNull();
    expect(mockLeave).toHaveBeenCalledWith(KEY);
  });

  it('is M68 with the flag off, and calls nothing of the group', async () => {
    mockFlag.mockImplementation(() => ok(false));
    await renderWithI18n(<ConversationRoute />);
    await settle();
    expect(screen.queryByLabelText('Message')).toBeNull();
    expect(mockPage).not.toHaveBeenCalled();
    expect(mockJoin).not.toHaveBeenCalled();
  });
});

describe('a refusal that says the group is not the caller’s (M71)', () => {
  const open = async () => {
    const source = groupSource();
    const hook = await renderHook(() => useConversation(GROUP, true, source));
    await settle();
    return hook;
  };

  it.each([
    ['not_found', notFound],
    ['not_available', switchedOff],
  ])('drops the thread when a send is refused with %s', async (_code, answer) => {
    const { result } = await open();
    mockSend.mockImplementation(answer);
    await act(() => {
      result.current.send({ body: 'On the way' });
    });
    await settle();
    expect(result.current.query.status).toBe('notFound');
    expect(mockLeave).toHaveBeenCalledWith(KEY);
    expect(takeWaiting(GROUP)).toEqual([]);
  });

  it.each([
    ['not_found', notFound],
    ['not_available', switchedOff],
  ])('drops the thread when an older page is refused with %s', async (_code, answer) => {
    mockPage.mockImplementation(() => ok({ conversation: group, messages: [line], hasMore: true }));
    const { result } = await open();
    mockPage.mockImplementation(answer);
    await act(() => {
      result.current.loadOlder();
    });
    await settle();
    expect(result.current.query.status).toBe('notFound');
    expect(mockLeave).toHaveBeenCalledWith(KEY);
  });

  it('drops the thread when the read marker is refused because the group is gone', async () => {
    mockMark.mockImplementation(notFound);
    const { result } = await open();
    expect(result.current.query.status).toBe('notFound');
    expect(mockLeave).toHaveBeenCalledWith(KEY);
  });

  it('keeps the thread when only the marked message is not found', async () => {
    mockMark.mockImplementation(() => refused('not_found', { field: 'last_message_id' }));
    const { result } = await open();
    expect(result.current.query.status).toBe('ready');
    expect(groupSource().gone?.({ code: 'not_found', params: { field: 'last_message_id' } })).toBe(
      false,
    );
  });
});

describe('the group’s calls behind the screen', () => {
  it('keeps the newer topic when an older page is answered late', async () => {
    const source = groupSource();
    const { signal } = new AbortController();
    source.subscribe(GROUP, { onMessageCreated: jest.fn(), onStatus: jest.fn() });
    await source.list(GROUP, { limit: 30 }, signal);
    let answerLate: (value: unknown) => void = () => undefined;
    mockPage.mockImplementationOnce(() => new Promise((resolve) => (answerLate = resolve)));
    const older = source.list(GROUP, { before: 1, limit: 30 }, signal);
    mockPage.mockImplementation(() => page(NEXT_KEY));
    await source.list(GROUP, { after: 1, limit: 100 }, signal);
    answerLate(await page(KEY));
    await older;
    expect(mockJoin.mock.calls.map((call) => call[0])).toEqual([KEY, NEXT_KEY]);
  });

  it('gives up a waiting line once the flag is off, with no further tries', async () => {
    mockPage.mockImplementation(switchedOff);
    const send = {
      clientMsgId: '3c000000-0000-4000-8000-0000000000f1',
      content: { body: 'On the way' },
      at: '2026-12-27T09:00:00.000Z',
      failed: false,
      waiting: true,
    };
    // As the hook hands a group's calls over.
    keepWaiting(GROUP, [send], waitingEpoch(), groupSource() as unknown as ThreadSource);
    await flushWaiting();
    await flushWaiting();
    expect(mockPage).toHaveBeenCalledTimes(1);
    expect(mockSend).not.toHaveBeenCalled();
    expect(takeWaiting(GROUP)).toEqual([{ ...send, failed: true }]);
  });
});

// The report of a group line (B92): the 1:1 chat's long press and sheets, on the line's sender.
describe('reporting a line of the group (M71)', () => {
  const nearby = "Attach nearby messages, including other members'";
  const theirs = () => screen.getByRole('text', { name: /^Maya Khoury, 10:00: See you all/ });
  const open = async (role: GroupConversation['role'] = 'passenger') => {
    mockPage.mockImplementation(() =>
      ok({ conversation: { ...group, role }, messages: [line], hasMore: false }),
    );
    await renderWithI18n(<ConversationRoute />);
    await settle();
  };
  const fill = async () => {
    await fireEvent(theirs(), 'longPress');
    await fireEvent.press(screen.getByRole('button', { name: 'Inappropriate messages' }));
  };
  const send = async () => {
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    await settle();
  };

  it('offers Report message on another member’s line, over the chat, about its sender', async () => {
    await open();
    expect(theirs().props.accessibilityActions).toEqual([
      { name: 'report', label: 'Report message' },
    ]);
    await fireEvent(theirs(), 'accessibilityAction', { nativeEvent: { actionName: 'report' } });
    expect(screen.getByRole('header', { name: 'Report Maya Khoury' })).toBeOnTheScreen();
  });

  it.each([
    ['my own', { mine: true, sender: null }],
    ['a removed', { removed: true, body: null }],
    ['a system', { kind: 'system' as const }],
    ['a senderless', { sender: null }],
  ])('offers nothing on %s line', async (_which, change) => {
    mockPage.mockImplementation(() =>
      ok({ conversation: group, messages: [{ ...line, ...change }], hasMore: false }),
    );
    await renderWithI18n(<ConversationRoute />);
    await settle();
    const bubble = screen.getByRole('text', { name: /, 10:00: / });
    expect(bubble.props.accessibilityActions).toBeUndefined();
  });

  it('sends the line’s id with the yes to nearby messages, others’ included, and confirms', async () => {
    await open();
    await fill();
    expect(screen.getByRole('checkbox', { name: nearby })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: /Attach my messages with/ })).toBeNull();
    await send();
    expect(mockReport).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        targetKind: 'message',
        targetId: '1',
        source: 'chat',
        category: 'inappropriate_message',
        includeConversation: true,
      }),
      expect.anything(),
    );
    expect(screen.getByText('Report sent.')).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Inappropriate messages' })).toBeNull();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it('sends the line alone when the box is unticked', async () => {
    await open();
    await fill();
    await fireEvent.press(screen.getByRole('checkbox', { name: nearby }));
    await send();
    expect(mockReport).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ targetId: '1', includeConversation: false }),
      expect.anything(),
    );
  });

  // block_user refuses a co-passenger never met one to one, and a group line does not say who drives.
  it('offers a passenger no block', async () => {
    await open();
    await fill();
    expect(screen.queryByRole('checkbox', { name: /Also block/ })).toBeNull();
  });

  it('lets the driver block the sender, then leaves for Chats', async () => {
    await open('driver');
    await fill();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Also block Maya Khoury' }));
    await send();
    expect(mockBlock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: maya.id }),
      expect.anything(),
    );
    expect(screen.getByText('Report sent. Maya Khoury is blocked.')).toBeOnTheScreen();
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    expect(mockRouter.dismissTo.mock.calls).toEqual([['/chats']]);
  });

  it('keeps the blocked name, and the next report, while another line is reported', async () => {
    const second: Message = {
      ...line,
      id: 2,
      body: 'On my way',
      createdAt: '2026-12-27T08:01:00Z',
      sender: karim,
    };
    mockPage.mockImplementation(() =>
      ok({ conversation: { ...group, role: 'driver' }, messages: [line, second], hasMore: false }),
    );
    await renderWithI18n(<ConversationRoute />);
    await settle();
    await fill();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Also block Maya Khoury' }));
    await send();
    await fireEvent(
      screen.getByRole('text', { name: /^Karim Haddad, 10:01: On my way/ }),
      'longPress',
    );
    expect(screen.getByText('Report sent. Maya Khoury is blocked.')).toBeOnTheScreen();
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(screen.getByRole('header', { name: 'Report Karim Haddad' })).toBeOnTheScreen();
  });

  it('says a refused report could not be sent, and keeps the sheet', async () => {
    mockReport.mockImplementation(notFound);
    await open();
    await fill();
    await send();
    expect(screen.getByText("Couldn't send your report. Try again.")).toBeOnTheScreen();
    expect(screen.queryByText('Report sent.')).toBeNull();
    expect(screen.getByRole('button', { name: /Send report/ })).toBeOnTheScreen();
  });
});

describe('groups beside the 1:1 threads (M14)', () => {
  const thread = (id: string, at: string): Conversation => ({
    id,
    role: 'passenger',
    otherMember: karim,
    trip: group.trip,
    lastMessage: {
      kind: 'text',
      excerpt: 'Hi',
      quickReplyCode: null,
      removed: false,
      at,
      mine: true,
    },
    unreadCount: 0,
    state: 'open',
    openedAt: group.openedAt,
    readOnlyAt: group.readOnlyAt,
    purgeAfter: group.purgeAfter,
    otherReadAt: null,
  });

  it('puts each group at its time, keeping both lists’ own order', () => {
    const newer = thread('newer', '2026-12-27T10:00:00Z');
    const older = thread('older', '2026-12-26T10:00:00Z');
    const [active] = chatSections([newer, older], (key) => key, [group]);
    expect(active?.rows.map((row) => row.id)).toEqual(['newer', GROUP, 'older']);
  });
});
