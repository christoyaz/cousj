// M42's route (05 §3.2 `(app)/chat/[conversationId]`, M42; B35 part 3c): it reads the thread of the
// `conversationId` param through useConversation (the hook has its own suite) and draws ConversationScreen:
// the other member and the trip, the messages with my sends' states, the quick replies on trip day only, the
// composer, the read-only banner, "Reconnecting…", a refusal, and the loading, error and not-found states as
// the other routes do. Fictitious personas only; the hook is a fake.
import type { Conversation, Message } from '@cousj/schemas';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import type { ReportOutcome, ReportSendStatus, ReportSubmission } from '../../safety';
import type { ConversationQuery } from '../conversation-queries';
import { ConversationRoute } from '../screens/ConversationRoute';

// M68 comes from features/boot, whose barrel reaches AsyncStorage (B24): its Jest stand-in.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const ID = '3c000000-0000-4000-8000-000000000001';
const KARIM = '3c000000-0000-4000-8000-0000000000a1';
const TRIP = '3c000000-0000-4000-8000-0000000000b1';

const mockParams: { conversationId?: string | string[] } = {};
const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  dismissTo: jest.fn(),
  push: jest.fn(),
};
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
  useIsFocused: () => mockFocus.on,
}));

const mockFocus = { on: true };
const mockHook = {
  retry: jest.fn(),
  send: jest.fn(),
  resend: jest.fn(),
  loadOlder: jest.fn(),
};
const mockUseConversation = jest.fn<ConversationQuery, [string, boolean]>();

// The report's call is the safety feature's (useReportMember has its own suite): a fake that keeps its own status
// as the real hook does, so a failed send shows its strip and a reset clears it.
const mockReportHook: {
  submit: jest.Mock<Promise<ReportOutcome | null>, [string, ReportSubmission, string?]>;
  reset: jest.Mock;
} = {
  submit: jest.fn<Promise<ReportOutcome | null>, [string, ReportSubmission, string?]>(),
  reset: jest.fn(),
};
jest.mock('../../safety', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  return {
    ...jest.requireActual<object>('../../safety'),
    useReportMember: () => {
      const [status, setStatus] = useState<ReportSendStatus>('idle');
      return {
        status,
        submit: async (id: string, submission: ReportSubmission, messageId?: string) => {
          const outcome = await mockReportHook.submit(id, submission, messageId);
          setStatus(outcome === 'failed' ? 'error' : 'idle');
          return outcome;
        },
        reset: () => {
          setStatus('idle');
          mockReportHook.reset();
        },
      };
    },
  };
});

jest.mock('../conversation-queries', () => ({
  useConversation: (id: string, focused: boolean) => ({
    query: mockUseConversation(id, focused),
    ...mockHook,
  }),
}));

// Wed 16 Dec 2026, 10:00 in Beirut; the trip leaves Thu 17 Dec at 07:30.
const NOW = new Date('2026-12-16T08:00:00Z');

const CONVERSATION: Conversation = {
  id: ID,
  role: 'passenger',
  otherMember: { id: KARIM, firstName: 'Karim', lastName: 'Haddad', verified: true },
  trip: {
    id: TRIP,
    status: 'scheduled',
    direction: 'to_campus',
    campus: { id: '3c000000-0000-4000-8000-0000000000c1', code: 'CST', shortName: 'Sciences' },
    departureAt: '2026-12-17T05:30:00Z',
  },
  lastMessage: null,
  unreadCount: 0,
  state: 'open',
  openedAt: '2026-12-15T08:00:00Z',
  readOnlyAt: '2026-12-24T08:00:00Z',
  purgeAfter: '2027-01-16T08:00:00Z',
  otherReadAt: null,
};

const MESSAGES: Message[] = [
  {
    id: 1,
    kind: 'text',
    body: 'Perfect, see you tomorrow!',
    quickReplyCode: null,
    removed: false,
    createdAt: '2026-12-16T07:31:00Z',
    mine: false,
    clientMsgId: null,
  },
  {
    id: 2,
    kind: 'quick_reply',
    body: null,
    quickReplyCode: 'on_my_way',
    removed: false,
    createdAt: '2026-12-16T07:40:00Z',
    mine: true,
    clientMsgId: '3c000000-0000-4000-8000-0000000000f1',
  },
  {
    id: 3,
    kind: 'text',
    body: null,
    quickReplyCode: null,
    removed: true,
    createdAt: '2026-12-16T07:45:00Z',
    mine: false,
    clientMsgId: null,
  },
];

/** The bubble of a stored message, by its id. */
const bubble = (id: number) =>
  within(screen.getByTestId(`message-${String(id)}`)).getByRole('text', { name: /, \d\d:\d\d: / });

function reads(over: Partial<Extract<ConversationQuery, { status: 'ready' }>> = {}): void {
  mockUseConversation.mockReturnValue({
    status: 'ready',
    conversation: CONVERSATION,
    messages: MESSAGES,
    pending: [],
    reconnecting: false,
    refusal: null,
    older: 'none',
    ...over,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW });
  mockParams.conversationId = ID;
  mockRouter.canGoBack.mockReturnValue(true);
  mockFocus.on = true;
  mockReportHook.submit.mockResolvedValue('sent');
});

afterEach(() => {
  jest.useRealTimers();
});

describe('ConversationRoute: M42', () => {
  it('reads the thread of the param and shows the other member, the trip and the messages', async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    expect(mockUseConversation).toHaveBeenCalledWith(ID, true);
    expect(screen.getByText('Karim Haddad')).toBeOnTheScreen();
    expect(screen.getByText('Tomorrow · To CST 07:30')).toBeOnTheScreen();
    expect(screen.getByText('Perfect, see you tomorrow!')).toBeOnTheScreen();
    // My quick reply in the passenger's words, and a removed message in the app's own words.
    expect(screen.getByText('On my way')).toBeOnTheScreen();
    expect(screen.getByText('Message removed')).toBeOnTheScreen();
    expect(screen.getByLabelText('Message')).toBeOnTheScreen();
  });

  it('shows the quick replies only from T−60, and a chip sends its code', async () => {
    reads();
    const view = await renderWithI18n(<ConversationRoute />);
    expect(screen.queryByText("I can't find you")).toBeNull();
    await view.unmount();
    jest.setSystemTime(new Date('2026-12-17T04:45:00Z'));
    await renderWithI18n(<ConversationRoute />);
    await fireEvent.press(screen.getByText("I can't find you"));
    expect(mockHook.send).toHaveBeenCalledWith({ quickReply: 'cant_find_you' });
  });

  it('sends the draft without its edges and empties the field', async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    await fireEvent.changeText(screen.getByLabelText('Message'), '  See you at 7  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(mockHook.send).toHaveBeenCalledWith({ body: 'See you at 7' });
    expect(screen.getByLabelText('Message').props.value).toBe('');
  });

  it("shows a send's state, and Retry sends a failed one again", async () => {
    reads({
      pending: [
        {
          clientMsgId: 'a',
          content: { body: 'First' },
          at: '2026-12-16T07:50:00Z',
          failed: false,
          waiting: false,
        },
        {
          clientMsgId: 'b',
          content: { body: 'Second' },
          at: '2026-12-16T07:51:00Z',
          failed: true,
          waiting: false,
        },
        {
          clientMsgId: 'c',
          content: { body: 'Third' },
          at: '2026-12-16T07:52:00Z',
          failed: false,
          waiting: true,
        },
      ],
    });
    await renderWithI18n(<ConversationRoute />);
    expect(screen.getByText('First')).toBeOnTheScreen();
    // A send waiting for the network is still a pending bubble (05 §9.1), with no Retry.
    expect(screen.getByRole('text', { name: 'You, 09:52: Third, Sending' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
    expect(mockHook.resend).toHaveBeenCalledWith('b');
  });

  it("draws the read mark on my messages up to the other member's read marker, to the microsecond (3d)", async () => {
    const later: Message = {
      ...(MESSAGES[1] as Message),
      id: 4,
      quickReplyCode: 'at_pickup',
      createdAt: '2026-12-16T07:46:00.000500+00:00',
      clientMsgId: '3c000000-0000-4000-8000-0000000000f2',
    };
    reads({
      conversation: { ...CONVERSATION, otherReadAt: '2026-12-16T07:46:00.0004+00:00' },
      messages: [...MESSAGES, later],
    });
    await renderWithI18n(<ConversationRoute />);
    expect(screen.getByRole('text', { name: 'You, 09:40: On my way, Read' })).toBeOnTheScreen();
    expect(
      screen.getByRole('text', { name: "You, 09:46: I'm at the pickup, Sent" }),
    ).toBeOnTheScreen();
  });

  it('no read marker: my messages read Sent; earlier messages load from the button (3d)', async () => {
    reads({ older: 'more' });
    await renderWithI18n(<ConversationRoute />);
    expect(screen.getByRole('text', { name: 'You, 09:40: On my way, Sent' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Show earlier messages' }));
    expect(mockHook.loadOlder).toHaveBeenCalled();
  });

  it('shows a refusal and "Reconnecting…" above the composer', async () => {
    reads({
      reconnecting: true,
      refusal: { code: 'invalid_input', params: { rule: 'community_rules' } },
    });
    await renderWithI18n(<ConversationRoute />);
    expect(screen.getByText('Reconnecting…')).toBeOnTheScreen();
    expect(
      screen.getByText("This message goes against the community rules, so it wasn't sent."),
    ).toBeOnTheScreen();
  });

  it('a read-only thread shows the banner with its deletion date and no composer', async () => {
    reads({ conversation: { ...CONVERSATION, state: 'read_only' } });
    await renderWithI18n(<ConversationRoute />);
    expect(
      screen.getByText('This chat is read-only. It will be deleted on Sat 16 Jan.'),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText('Message')).toBeNull();
  });

  it('the header opens the person card and the trip; Back leaves', async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    await fireEvent.press(screen.getByRole('button', { name: /Karim Haddad/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(
      expect.stringMatching(new RegExp(`^/person/${KARIM}\\?context=trip:[0-9a-f-]{36}$`)),
    );
    await fireEvent(screen.getByRole('button', { name: /Karim Haddad/ }), 'accessibilityAction', {
      nativeEvent: { actionName: 'openTrip' },
    });
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/trip/${TRIP}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('a failed read has Get help, which opens M67 (B26)', async () => {
    mockUseConversation.mockReturnValue({
      status: 'error',
      error: { code: 'network', params: {} },
      retrying: false,
    });
    await renderWithI18n(<ConversationRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/help');
  });

  it('loading, error with Try again, and not found (also a hidden member or a list param) as M68', async () => {
    mockUseConversation.mockReturnValue({ status: 'loading' });
    const loading = await renderWithI18n(<ConversationRoute />);
    // S-LOAD shows after 300 ms (05 §4.1).
    await act(() => jest.advanceTimersByTime(300));
    expect(screen.getByTestId('conversation-loading')).toBeOnTheScreen();
    await loading.unmount();
    mockUseConversation.mockReturnValue({
      status: 'error',
      error: { code: 'network', params: {} },
      retrying: false,
    });
    const error = await renderWithI18n(<ConversationRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockHook.retry).toHaveBeenCalled();
    await error.unmount();
    reads({ conversation: { ...CONVERSATION, otherMember: null } });
    const hidden = await renderWithI18n(<ConversationRoute />);
    expect(screen.queryByText('Karim Haddad')).toBeNull();
    expect(screen.getByTestId('not-found')).toBeOnTheScreen();
    await hidden.unmount();
    mockParams.conversationId = [ID, ID];
    mockUseConversation.mockReturnValue({ status: 'notFound' });
    await renderWithI18n(<ConversationRoute />);
    expect(mockUseConversation).toHaveBeenLastCalledWith('', true);
    expect(screen.getByTestId('not-found')).toBeOnTheScreen();
  });
});

describe('ConversationRoute: the ⋯ menu and the report (B39 part 3b, S0-127, DS-08)', () => {
  const openReport = async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'More' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Report Karim Haddad' }));
  };

  it('⋯ opens the menu over the chat, not the person card', async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    expect(screen.queryByRole('button', { name: 'Report Karim Haddad' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('button', { name: 'Report Karim Haddad' })).toBeOnTheScreen();
    expect(mockRouter.push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('button', { name: 'Report Karim Haddad' })).toBeNull();
  });

  it('Report opens the sheet for the other member, in full name, with the choice to attach the conversation, ticked', async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    await openReport();
    expect(screen.getByRole('header', { name: 'Report Karim Haddad' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Report Karim Haddad' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Asked for cash or more money' }));
    expect(
      screen.getByRole('checkbox', { name: 'Attach my messages with Karim Haddad' }),
    ).toBeChecked();
  });

  it('Send report sends the category, the note and the block to the hook with the member id, then confirms with a snackbar and closes', async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    await openReport();
    await fireEvent.press(screen.getByRole('button', { name: 'Asked for cash or more money' }));
    await fireEvent.changeText(screen.getByLabelText('Add details (optional)'), '  Cash, please  ');
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    expect(mockReportHook.submit).toHaveBeenCalledWith(
      KARIM,
      {
        category: 'asked_for_cash_or_fare',
        note: 'Cash, please',
        alsoBlock: false,
        includeConversation: true,
      },
      undefined,
    );
    expect(await screen.findByText('Report sent.')).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Report Karim Haddad' })).toBeNull();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('unticking the attach box sends the report without the conversation', async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    await openReport();
    await fireEvent.press(screen.getByRole('button', { name: 'Other' }));
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'Attach my messages with Karim Haddad' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    expect(mockReportHook.submit).toHaveBeenCalledWith(
      KARIM,
      {
        category: 'other',
        note: null,
        alsoBlock: false,
        includeConversation: false,
      },
      undefined,
    );
  });

  it.each([
    ['sent_blocked', 'Report sent. Karim Haddad is blocked.'],
    ['sent_block_failed', "Report sent, but Karim Haddad couldn't be blocked."],
  ] as const)('says %s in its own words', async (outcome, text) => {
    reads();
    mockReportHook.submit.mockResolvedValue(outcome);
    await renderWithI18n(<ConversationRoute />);
    await openReport();
    await fireEvent.press(screen.getByRole('button', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Also block Karim Haddad' }));
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    expect(mockReportHook.submit).toHaveBeenCalledWith(
      KARIM,
      {
        category: 'other',
        note: null,
        alsoBlock: true,
        includeConversation: true,
      },
      undefined,
    );
    expect(await screen.findByText(text)).toBeOnTheScreen();
  });

  // A block hides the thread from both (03 §1.3, 05 P8): the screen must not stay on the blocked member's
  // messages with an open composer. It leaves when the confirmation goes, as M62 does from a profile.
  it.each([
    ['sent_blocked', 1],
    ['sent_block_failed', 0],
    ['sent', 0],
  ] as const)('leaves the thread for Chats after %s: %i times', async (outcome, times) => {
    jest.useFakeTimers();
    reads();
    mockReportHook.submit.mockResolvedValue(outcome);
    await renderWithI18n(<ConversationRoute />);
    await openReport();
    await fireEvent.press(screen.getByRole('button', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    expect(mockRouter.dismissTo.mock.calls).toEqual(times === 1 ? [['/chats']] : []);
    jest.useRealTimers();
  });

  async function sendReport(block: boolean) {
    await openReport();
    await fireEvent.press(screen.getByRole('button', { name: 'Other' }));
    if (block) {
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Also block Karim Haddad' }));
    }
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
  }

  // Typing draws the route again, so that it reads the focus it has now.
  let typed = 0;
  const redraw = () => fireEvent.changeText(screen.getByLabelText('Message'), String((typed += 1)));

  // The header stays tappable under the confirmation: its end must not pull the member off that page.
  it('after a block, waits with leaving while another page is on top', async () => {
    jest.useFakeTimers();
    reads();
    mockReportHook.submit.mockResolvedValue('sent_blocked');
    await renderWithI18n(<ConversationRoute />);
    await sendReport(true);
    mockFocus.on = false;
    await redraw();
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    mockFocus.on = true;
    await redraw();
    expect(mockRouter.dismissTo.mock.calls).toEqual([['/chats']]);
    jest.useRealTimers();
  });

  it('after a block, a second report under the confirmation does not cancel the exit', async () => {
    jest.useFakeTimers();
    reads();
    mockReportHook.submit.mockResolvedValue('sent_blocked');
    await renderWithI18n(<ConversationRoute />);
    await sendReport(true);
    mockReportHook.submit.mockResolvedValue('sent');
    await sendReport(false);
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    expect(mockRouter.dismissTo.mock.calls).toEqual([['/chats']]);
    jest.useRealTimers();
  });

  it('a failed send keeps the sheet open with the error, and reopening starts clean', async () => {
    reads();
    mockReportHook.submit.mockResolvedValue('failed');
    await renderWithI18n(<ConversationRoute />);
    await openReport();
    await fireEvent.press(screen.getByRole('button', { name: 'Other' }));
    await fireEvent.changeText(screen.getByLabelText('Add details (optional)'), 'Keep me');
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    expect(await screen.findByText("Couldn't send your report. Try again.")).toBeOnTheScreen();
    expect(screen.queryByText('Report sent.')).toBeNull();
    expect(screen.getByRole('header', { name: 'Other' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(mockReportHook.reset).toHaveBeenCalled();
    await openReport();
    expect(screen.getByText('What happened?')).toBeOnTheScreen();
    expect(screen.queryByText("Couldn't send your report. Try again.")).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Other' }));
    expect(screen.getByLabelText('Add details (optional)').props.value).toBe('');
  });

  it('a second tap on Send while the first runs sends nothing (the hook answers null) and changes nothing', async () => {
    reads();
    mockReportHook.submit.mockResolvedValue(null);
    await renderWithI18n(<ConversationRoute />);
    await openReport();
    await fireEvent.press(screen.getByRole('button', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    expect(screen.queryByText('Report sent.')).toBeNull();
    expect(screen.getByRole('header', { name: 'Other' })).toBeOnTheScreen();
  });

  it("a long press on the other member's message reports that message, over the chat (05 M42)", async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    await fireEvent(bubble(1), 'longPress');
    expect(screen.getByRole('header', { name: 'Report Karim Haddad' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Inappropriate messages' }));
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    expect(mockReportHook.submit).toHaveBeenCalledWith(
      KARIM,
      expect.objectContaining({ includeConversation: true }),
      '1',
    );
  });

  it('a later report from the menu is of the member again', async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    await fireEvent(bubble(1), 'longPress');
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await openReport();
    await fireEvent.press(screen.getByRole('button', { name: 'Other' }));
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    expect(mockReportHook.submit).toHaveBeenCalledWith(KARIM, expect.anything(), undefined);
  });

  it('my own and a removed message cannot be reported', async () => {
    reads();
    await renderWithI18n(<ConversationRoute />);
    for (const id of [2, 3]) {
      expect(bubble(id).props.accessibilityActions).toBeUndefined();
    }
  });

  it('keeps the message a report is about while its sheet is open, and hides the chat behind it from a screen reader', async () => {
    reads({
      messages: [
        ...MESSAGES,
        {
          id: 9,
          kind: 'text',
          body: 'Another line.',
          quickReplyCode: null,
          removed: false,
          createdAt: '2026-12-16T07:50:00Z',
          mine: false,
          clientMsgId: null,
        },
      ],
    });
    await renderWithI18n(<ConversationRoute />);
    const later = bubble(9);
    await fireEvent(bubble(1), 'longPress');
    await fireEvent.press(screen.getByRole('button', { name: 'Inappropriate messages' }));
    expect(screen.queryByTestId('message-9')).toBeNull();
    await fireEvent(later, 'accessibilityAction', { nativeEvent: { actionName: 'report' } });
    await fireEvent.press(screen.getByRole('button', { name: /Send report/ }));
    expect(mockReportHook.submit).toHaveBeenCalledWith(KARIM, expect.anything(), '1');
  });
});
