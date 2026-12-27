// What lets M42's screen and hook serve another kind of thread (B92): a header with stacked initials and no
// menu, a sender's name over their bubble and in the announcement, and a hook whose calls are given to it,
// the waiting sends' included. Fictitious personas only.
import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, Pressable } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { ChatHeader } from '../components/ChatHeader';
import { MessageThread, type ChatMessage } from '../components/MessageThread';
import { useConversation } from '../conversation-queries';
import { ConversationScreen } from '../screens/ConversationScreen';
import type { ThreadSource } from '../thread-source';
import { clearWaitingSends, flushWaiting } from '../waiting-sends';

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({ auth: { onAuthStateChange: () => undefined } }),
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));

const ID = '3c000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-12-27T09:00:00Z');
const TRIP = {
  direction: 'to_campus' as const,
  campusCode: 'CST',
  departureAt: new Date('2026-12-28T05:30:00Z'),
};
const THEIRS: ChatMessage = {
  id: '1',
  at: '2026-12-27T08:00:00Z',
  mine: false,
  author: 'Maya Khoury',
  side: 'passenger',
  body: 'See you all',
  quickReplyCode: null,
  state: 'sent',
};

describe('the header of a thread with several others', () => {
  it('stacks up to three of them and draws no menu button', async () => {
    await renderWithI18n(
      <ChatHeader
        name="Monday's ride"
        verified={false}
        people={['Karim Haddad', 'Maya Khoury', 'Rita Saab', 'Jad Nassar']}
        trip={TRIP}
        now={NOW}
        onBack={jest.fn()}
        onOpenPerson={jest.fn()}
        onOpenTrip={jest.fn()}
      />,
    );
    const stack = screen.getByTestId('stacked-avatars', { includeHiddenElements: true });
    expect(stack.children).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
  });
});

describe('a message with a named sender', () => {
  it('writes the name over the bubble, which is read with it', async () => {
    await renderWithI18n(<MessageThread messages={[THEIRS]} otherName="The group" now={NOW} />);
    expect(screen.getByText('Maya Khoury', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(
      screen.getByRole('text', { name: /^Maya Khoury, 10:00: See you all/ }),
    ).toBeOnTheScreen();
  });

  it('is announced with the sender’s name when it arrives', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    function Arriving() {
      const [messages, setMessages] = useState<ChatMessage[]>([]);
      return (
        <>
          <Pressable testID="arrive" onPress={() => setMessages([THEIRS])} />
          <ConversationScreen
            other={{ name: 'The group', verified: false }}
            trip={TRIP}
            side="passenger"
            messages={messages}
            now={NOW}
            quickReplies={false}
            readOnly={null}
            draft=""
            onChangeDraft={jest.fn()}
            onSend={jest.fn()}
            onQuickReply={jest.fn()}
            onRetry={jest.fn()}
            onBack={jest.fn()}
            onOpenPerson={jest.fn()}
            onOpenTrip={jest.fn()}
          />
        </>
      );
    }
    await renderWithI18n(<Arriving />);
    await fireEvent.press(screen.getByTestId('arrive'));
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Maya Khoury, /), { queue: true });
    announce.mockRestore();
  });
});

describe('useConversation with its calls given to it', () => {
  afterEach(() => {
    clearWaitingSends();
    jest.useRealTimers();
  });

  it('reads, joins, marks and sends through them, a send still waiting after it closes too', async () => {
    jest.useFakeTimers({ now: NOW });
    const unsubscribe = jest.fn();
    const subscribe = jest.fn(() => ({ unsubscribe }));
    const send = jest.fn(() =>
      Promise.resolve({ data: null, error: { code: 'network', params: {} } } as never),
    );
    const markRead = jest.fn(() => Promise.resolve({ data: null, error: null } as never));
    const list = jest.fn(() =>
      Promise.resolve({
        data: {
          conversation: { state: 'open' as const } as never,
          messages: [
            {
              id: 1,
              kind: 'text' as const,
              body: 'See you all',
              quickReplyCode: null,
              removed: false,
              createdAt: '2026-12-27T08:00:00Z',
              mine: false,
              clientMsgId: null,
            },
          ],
          hasMore: false,
        },
        error: null,
      }),
    );
    const source: ThreadSource = {
      list,
      send,
      markRead,
      subscribe,
    };
    const { result, unmount } = await renderHook(() => useConversation(ID, true, source));
    await act(() => jest.advanceTimersByTimeAsync(0));
    expect(subscribe).toHaveBeenCalledWith(ID, expect.anything());
    expect(list).toHaveBeenCalledWith(ID, expect.anything(), expect.anything());
    expect(markRead).toHaveBeenCalledWith(ID, 1, expect.anything());
    await act(async () => {
      result.current.send({ body: 'On the way' });
      await jest.advanceTimersByTimeAsync(0);
    });
    await unmount();
    expect(unsubscribe).toHaveBeenCalled();
    const sent = send.mock.calls.length;
    await flushWaiting();
    expect(send.mock.calls.length).toBe(sent + 1);
  });
});
