// M42, the conversation (05 M42, S0-120, S0-126; the M42 a11y annotations), typed props, no server: the top
// bar, the read-only banner first after it, the thread, the quick replies of the member's side only on trip
// day, then the composer. Read-only: the banner with the deletion date (or "Kept for a report"), no chips
// and no composer. A new message from the other member is announced, politely, while the screen is focused.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
} from 'react-native';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { TopOffset } from '../../../ui/RibbonFrame';
import type { ChatMessage } from '../components/MessageThread';
import { ConversationScreen, type ConversationScreenProps } from '../screens/ConversationScreen';

const NOW = new Date('2026-10-12T04:00:00Z'); // Mon 12 Oct, 07:00 in Beirut

const THREAD: ChatMessage[] = [
  {
    id: 'm1',
    at: '2026-10-11T15:20:00Z',
    mine: true,
    side: 'passenger',
    body: "Hi Karim, I'll be at the bus stop.",
    quickReplyCode: null,
    state: 'sent',
  },
  {
    id: 'm2',
    at: '2026-10-11T15:31:00Z',
    mine: false,
    side: 'driver',
    body: 'Perfect, see you tomorrow!',
    quickReplyCode: null,
    state: 'sent',
  },
];

function props(overrides: Partial<ConversationScreenProps> = {}): ConversationScreenProps {
  return {
    other: { name: 'Karim Haddad', verified: true },
    trip: {
      direction: 'to_campus',
      campusCode: 'CST',
      departureAt: new Date('2026-10-12T04:30:00Z'),
    },
    side: 'passenger',
    messages: THREAD,
    now: NOW,
    quickReplies: false,
    readOnly: null,
    draft: '',
    onChangeDraft: jest.fn(),
    onSend: jest.fn(),
    onQuickReply: jest.fn(),
    onRetry: jest.fn(),
    onBack: jest.fn(),
    onOpenPerson: jest.fn(),
    onOpenTrip: jest.fn(),
    onMore: jest.fn(),
    ...overrides,
  };
}

const NEXT = 'Next step';

/** The screen drawn again with each step's props in turn, inside the same providers. */
function Live({ steps }: { steps: Partial<ConversationScreenProps>[] }) {
  const [index, setIndex] = useState(0);
  return (
    <>
      <ConversationScreen {...props(steps[index])} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={NEXT}
        onPress={() => setIndex((at) => Math.min(at + 1, steps.length - 1))}
      />
    </>
  );
}

async function nextStep() {
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name: NEXT }));
  });
}

describe('ConversationScreen (05 M42)', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('shows the header, the thread and the composer, with no quick replies off trip day', async () => {
    await renderWithI18n(<ConversationScreen {...props()} />);
    expect(screen.getByRole('button', { name: /^Karim Haddad, Verified/ })).toBeOnTheScreen();
    expect(screen.getByText('Perfect, see you tomorrow!')).toBeOnTheScreen();
    expect(screen.getByTestId('chat-composer')).toBeOnTheScreen();
    expect(screen.queryByTestId('quick-replies')).toBeNull();
  });

  it("shows the passenger's quick replies on trip day and sends a chip's code", async () => {
    const onQuickReply = jest.fn();
    await renderWithI18n(<ConversationScreen {...props({ quickReplies: true, onQuickReply })} />);
    expect(screen.getByRole('button', { name: "I'm in the car" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'On my way' }));
    expect(onQuickReply).toHaveBeenCalledWith('on_my_way');
  });

  it("shows the driver's set to a driver: the pickup point, never I'm in the car", async () => {
    await renderWithI18n(<ConversationScreen {...props({ side: 'driver', quickReplies: true })} />);
    expect(screen.getByRole('button', { name: "I'm at the pickup point" })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: "I'm in the car" })).toBeNull();
  });

  it('tips that no phone number is needed when the draft holds one, and still sends it (08 §9.3)', async () => {
    const onSend = jest.fn();
    // Made-up digits, joined here so that no line looks like a phone number (security/gitleaks.toml).
    const draft = ['70 ', '000 000'].join('');
    await renderWithI18n(<ConversationScreen {...props({ draft, onSend })} />);
    expect(
      screen.getByText("You don't need to share your phone number: keep chatting here."),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('shows no phone tip for an ordinary draft', async () => {
    await renderWithI18n(<ConversationScreen {...props({ draft: 'See you at 07:41' })} />);
    expect(screen.queryByTestId('chat-phone-tip')).toBeNull();
  });

  it('sends the draft from the composer', async () => {
    const onSend = jest.fn();
    await renderWithI18n(<ConversationScreen {...props({ draft: 'See you', onSend })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('read-only: the banner with the deletion date first after the header, no chips, no composer', async () => {
    await renderWithI18n(
      <ConversationScreen
        {...props({
          quickReplies: true,
          readOnly: { kept: false, deletesOn: new Date('2026-11-04T10:00:00Z') },
        })}
      />,
    );
    const banner = 'This chat is read-only. It will be deleted on Wed 4 Nov.';
    const texts = visibleTexts();
    expect(texts).toContain(banner);
    expect(texts.indexOf(banner)).toBeLessThan(texts.indexOf("Hi Karim, I'll be at the bus stop."));
    expect(texts.indexOf('Today · To CST 07:30')).toBeLessThan(texts.indexOf(banner));
    expect(screen.queryByTestId('chat-composer')).toBeNull();
    expect(screen.queryByTestId('quick-replies')).toBeNull();
  });

  it('read-only under a report: says it is kept for a report, with no date', async () => {
    await renderWithI18n(<ConversationScreen {...props({ readOnly: { kept: true } })} />);
    expect(screen.getByText('This chat is read-only. Kept for a report.')).toBeOnTheScreen();
    expect(screen.queryByTestId('chat-composer')).toBeNull();
  });

  // Review of batch 10: a failed message of mine keeps no Retry once the chat is read-only (Retry is a send).
  it('read-only: a failed message of mine has no Retry; open, it has one', async () => {
    const failed: ChatMessage = {
      id: 'tmp-9',
      at: '2026-10-12T04:09:00Z',
      mine: true,
      side: 'passenger',
      body: 'On the way.',
      quickReplyCode: null,
      state: 'failed',
    };
    const onRetry = jest.fn();
    const { unmount } = await renderWithI18n(
      <ConversationScreen {...props({ messages: [...THREAD, failed], onRetry })} />,
    );
    expect(screen.getByRole('button', { name: 'Retry' })).toBeOnTheScreen();
    await unmount();
    await renderWithI18n(
      <ConversationScreen
        {...props({ messages: [...THREAD, failed], onRetry, readOnly: { kept: true } })}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('shows the empty line when there is no message yet', async () => {
    await renderWithI18n(<ConversationScreen {...props({ messages: [] })} />);
    expect(screen.getByText('Say hello or use a quick reply.')).toBeOnTheScreen();
  });

  it('announces a new message from the other member, politely, and not the ones already there', async () => {
    const next: ChatMessage = {
      id: 'm3',
      at: '2026-10-12T04:10:00Z',
      mine: false,
      side: 'driver',
      body: 'Leaving now.',
      quickReplyCode: null,
      state: 'sent',
    };
    await renderWithI18n(<Live steps={[{}, { messages: [...THREAD, next] }]} />);
    expect(announce).not.toHaveBeenCalled();
    await nextStep();
    expect(announce.mock.calls).toEqual([['Karim Haddad, 07:10: Leaving now.', { queue: true }]]);
  });

  it('announces a quick reply in the sender’s words', async () => {
    const next: ChatMessage = {
      id: 'm3',
      at: '2026-10-12T04:10:00Z',
      mine: false,
      side: 'driver',
      body: null,
      quickReplyCode: 'at_pickup',
      state: 'sent',
    };
    await renderWithI18n(<Live steps={[{}, { messages: [...THREAD, next] }]} />);
    await nextStep();
    expect(announce.mock.calls).toEqual([
      ["Karim Haddad, 07:10: I'm at the pickup point", { queue: true }],
    ]);
  });

  it('does not announce my own message, nor any message while the screen is not focused', async () => {
    const mine: ChatMessage = {
      id: 'm3',
      at: '2026-10-12T04:10:00Z',
      mine: true,
      side: 'passenger',
      body: 'On the way.',
      quickReplyCode: null,
      state: 'sending',
    };
    const theirs: ChatMessage = { ...mine, id: 'm4', mine: false, side: 'driver', state: 'sent' };
    await renderWithI18n(
      <Live
        steps={[
          {},
          { messages: [...THREAD, mine] },
          { messages: [...THREAD, mine, theirs], focused: false },
        ]}
      />,
    );
    await nextStep();
    await nextStep();
    expect(screen.getAllByText('On the way.')).toHaveLength(2);
    expect(announce).not.toHaveBeenCalled();
  });

  // Review round 1 of B35: the send's temporary id becomes the server's in the same update as their message.
  it('announces their message when my send changes its id in the same update', async () => {
    const pending: ChatMessage = {
      id: 'tmp-1',
      at: '2026-10-12T04:09:00Z',
      mine: true,
      side: 'passenger',
      body: 'On the way.',
      quickReplyCode: null,
      state: 'sending',
    };
    const theirs: ChatMessage = {
      id: 'm4',
      at: '2026-10-12T04:10:00Z',
      mine: false,
      side: 'driver',
      body: 'Leaving now.',
      quickReplyCode: null,
      state: 'sent',
    };
    const stored: ChatMessage = { ...pending, id: 'm5', state: 'sent' };
    await renderWithI18n(
      <Live
        steps={[{ messages: [...THREAD, pending] }, { messages: [...THREAD, theirs, stored] }]}
      />,
    );
    await nextStep();
    expect(announce.mock.calls).toEqual([['Karim Haddad, 07:10: Leaving now.', { queue: true }]]);
  });

  it('announces their message that lands above my send still waiting for the network (3d)', async () => {
    const waiting: ChatMessage = {
      id: 'pending:a',
      at: '2026-10-12T04:09:00Z',
      mine: true,
      side: 'passenger',
      body: 'On the way.',
      quickReplyCode: null,
      state: 'sending',
    };
    const theirs: ChatMessage = {
      id: 'm4',
      at: '2026-10-12T04:10:00Z',
      mine: false,
      side: 'driver',
      body: 'Leaving now.',
      quickReplyCode: null,
      state: 'sent',
    };
    await renderWithI18n(
      <Live
        steps={[{ messages: [...THREAD, waiting] }, { messages: [...THREAD, theirs, waiting] }]}
      />,
    );
    await nextStep();
    expect(announce.mock.calls).toEqual([['Karim Haddad, 07:10: Leaving now.', { queue: true }]]);
  });

  it('does not announce the older messages a page above the thread brings (3d)', async () => {
    const older: ChatMessage = {
      id: 'm0',
      at: '2026-10-11T15:10:00Z',
      mine: false,
      side: 'driver',
      body: 'Hello from last week',
      quickReplyCode: null,
      state: 'sent',
    };
    await renderWithI18n(<Live steps={[{}, { messages: [older, ...THREAD] }]} />);
    await nextStep();
    expect(announce).not.toHaveBeenCalled();
  });

  it('offers the earlier messages above the thread, and loads them on a scroll to the top (3d)', async () => {
    const onLoadOlder = jest.fn();
    const view = await renderWithI18n(
      <ConversationScreen {...props({ older: 'more', onLoadOlder })} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Show earlier messages' }));
    expect(onLoadOlder).toHaveBeenCalledTimes(1);
    await fireEvent.scroll(screen.getByTestId('conversation-thread'), {
      nativeEvent: {
        contentOffset: { x: 0, y: 10 },
        contentSize: { width: 400, height: 2000 },
        layoutMeasurement: { width: 400, height: 600 },
      },
    });
    expect(onLoadOlder).toHaveBeenCalledTimes(2);
    await view.unmount();
    await renderWithI18n(<ConversationScreen {...props({ older: 'failed', onLoadOlder })} />);
    expect(screen.getByText("Couldn't load earlier messages.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onLoadOlder).toHaveBeenCalledTimes(3);
  });

  it('an older page holds the view where it was, even before any scroll (critique, low)', async () => {
    const scrollTo = jest
      .spyOn(ScrollView.prototype, 'scrollTo')
      .mockImplementation(() => undefined);
    const scrollToEnd = jest
      .spyOn(ScrollView.prototype, 'scrollToEnd')
      .mockImplementation(() => undefined);
    const older: ChatMessage = {
      ...(THREAD[1] as ChatMessage),
      id: 'm0',
      at: '2026-10-11T15:10:00Z',
    };
    await renderWithI18n(
      <Live steps={[{ older: 'more' }, { older: 'none', messages: [older, ...THREAD] }]} />,
    );
    const thread = screen.getByTestId('conversation-thread');
    await fireEvent(thread, 'contentSizeChange', 400, 500);
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    await nextStep();
    await fireEvent(thread, 'contentSizeChange', 400, 700);
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 200, animated: false });
  });

  it('shows no earlier-messages control when there are none, and a busy one while they load (3d)', async () => {
    const view = await renderWithI18n(<ConversationScreen {...props({ older: 'none' })} />);
    expect(screen.queryByRole('button', { name: 'Show earlier messages' })).toBeNull();
    await view.unmount();
    await renderWithI18n(<ConversationScreen {...props({ older: 'loading' })} />);
    expect(screen.getByRole('button', { name: 'Show earlier messages' })).toBeDisabled();
  });

  it('does not say an older message again when a newer one leaves the list', async () => {
    const pending: ChatMessage = {
      id: 'tmp-1',
      at: '2026-10-12T04:09:00Z',
      mine: true,
      side: 'passenger',
      body: 'On the way.',
      quickReplyCode: null,
      state: 'failed',
    };
    await renderWithI18n(
      <Live steps={[{ messages: [...THREAD, pending] }, { messages: THREAD }]} />,
    );
    await nextStep();
    expect(announce).not.toHaveBeenCalled();
  });
});

describe('ConversationScreen and the keyboard', () => {
  it.each(['android', 'ios'] as const)('on %s pads the composer above it', async (os) => {
    const before = Platform.OS;
    Platform.OS = os;
    const draw = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
    await renderWithI18n(<ConversationScreen {...props()} />);
    Platform.OS = before;
    const view = draw.mock.contexts.at(-1) as { props: { behavior?: string } };
    expect(view.props.behavior).toBe('padding');
    draw.mockRestore();
  });
});

// The "Reconnecting…" line is a live region, which only Android has.
describe('ConversationScreen on iOS: the connection line (05 M42 S-OFF)', () => {
  let said: string[];
  beforeEach(() => {
    said = [];
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((words) => void said.push(words));
  });
  afterEach(() => jest.restoreAllMocks());

  it('says "Reconnecting…" when the line appears', async () => {
    await renderWithI18n(<Live steps={[{}, { reconnecting: true }]} />);
    expect(said).toEqual([]);
    await nextStep();
    expect(said).toEqual(['Reconnecting…']);
  });

  it('says nothing while another screen covers this one', async () => {
    await renderWithI18n(<ConversationScreen {...props({ reconnecting: true, focused: false })} />);
    expect(said).toEqual([]);
  });
});

describe('ConversationScreen under the ribbon', () => {
  it('counts what the ribbon takes when it clears the keyboard (05 §4.7)', async () => {
    const draw = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
    await renderWithI18n(
      <TopOffset.Provider value={72}>
        <ConversationScreen {...props()} />
      </TopOffset.Provider>,
    );
    const view = draw.mock.contexts.at(-1) as { props: { keyboardVerticalOffset?: number } };
    expect(view.props.keyboardVerticalOffset).toBe(72);
    draw.mockRestore();
  });
});

describe('ConversationScreen under the ribbon', () => {
  it('counts what the ribbon takes when it clears the keyboard (05 §4.7)', async () => {
    const draw = jest.spyOn(KeyboardAvoidingView.prototype, 'render');
    await renderWithI18n(
      <TopOffset.Provider value={72}>
        <ConversationScreen {...props()} />
      </TopOffset.Provider>,
    );
    const view = draw.mock.contexts.at(-1) as { props: { keyboardVerticalOffset?: number } };
    expect(view.props.keyboardVerticalOffset).toBe(72);
    draw.mockRestore();
  });
});
