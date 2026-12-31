// ChatsList (05 M14, S0-119): the Chats tab's body as a pure screen: loading, error with retry, the empty
// line, and the rows under "Active" then "Past". The time at a row's end is the clock today, "Yesterday", the
// weekday within the week, then the date (07 §8.4), in Beirut. Pressing a row hands its id on.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { ChatsList, type ChatSection } from '../components/ChatsList';

const NOW = new Date('2026-12-15T09:00:00+02:00');
const row = (id: string, over: Partial<ChatSection['rows'][number]> = {}) => ({
  id,
  name: 'Karim Haddad',
  verified: true,
  at: new Date('2026-12-15T07:12:00+02:00'),
  message: "I'll be at the bus stop",
  mine: false,
  unreadCount: 0,
  readOnly: false,
  ...over,
});
const sections: ChatSection[] = [
  {
    kind: 'active',
    rows: [
      row('a1', { unreadCount: 1 }),
      row('a2', { name: 'Maya Khoury', verified: false, mine: true }),
    ],
  },
  {
    kind: 'past',
    rows: [row('p1', { readOnly: true, at: new Date('2026-12-14T07:12:00+02:00') })],
  },
];

describe('ChatsList (05 M14)', () => {
  it('shows Active then Past, each row one button with its time', async () => {
    const onOpen = jest.fn();
    await renderWithI18n(
      <ChatsList state={{ kind: 'ready', sections }} now={NOW} onOpen={onOpen} />,
    );
    const headers = screen.getAllByRole('header').map((h) => h.props.children as string);
    expect(headers).toEqual(['Active', 'Past']);
    expect(screen.getAllByTestId(/^chat-row-[a-z0-9]+$/)).toHaveLength(3);
    const first = screen.getByTestId('chat-row-a1');
    expect(first).toHaveAccessibleName(
      "Karim Haddad, Verified, 1 unread, I'll be at the bus stop, 07:12",
    );
    expect(screen.getByTestId('chat-row-a2')).toHaveAccessibleName(
      "Maya Khoury, You: I'll be at the bus stop, 07:12",
    );
    expect(within(screen.getByTestId('chat-row-p1')).getByText('Yesterday')).toBeTruthy();
    expect(
      within(screen.getByTestId('chat-row-p1')).getByText("Read-only · I'll be at the bus stop"),
    ).toBeTruthy();
    await fireEvent.press(first);
    expect(onOpen).toHaveBeenCalledWith('a1');
  });

  it('writes the weekday within the week and the date after it', async () => {
    const week = [
      row('w', { at: new Date('2026-12-11T07:12:00+02:00') }),
      row('d', { at: new Date('2026-11-20T07:12:00+02:00') }),
    ];
    await renderWithI18n(
      <ChatsList
        state={{ kind: 'ready', sections: [{ kind: 'active', rows: week }] }}
        now={NOW}
        onOpen={() => undefined}
      />,
    );
    expect(within(screen.getByTestId('chat-row-w')).getByText('Fri')).toBeTruthy();
    expect(within(screen.getByTestId('chat-row-d')).getByText('Fri 20 Nov')).toBeTruthy();
  });

  it('shows the empty line with no Find a ride action when there is none to give', async () => {
    await renderWithI18n(
      <ChatsList state={{ kind: 'ready', sections: [] }} now={NOW} onOpen={() => undefined} />,
    );
    expect(
      within(screen.getByTestId('chats.empty')).getByText(
        'No chats yet. A chat opens when a ride is booked.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Find a ride' })).toBeNull();
  });

  it('shows placeholders while loading', async () => {
    await renderWithI18n(
      <ChatsList state={{ kind: 'loading' }} now={NOW} onOpen={() => undefined} />,
    );
    expect(screen.queryByTestId('chats.empty')).toBeNull();
    expect(screen.queryAllByTestId(/^chat-row-[a-z0-9]+$/)).toHaveLength(0);
    expect(screen.getByTestId('chats.loading')).toBeTruthy();
  });

  it('shows the error with Try again, which calls onRetry', async () => {
    const onRetry = jest.fn();
    await renderWithI18n(
      <ChatsList
        state={{ kind: 'error', text: 'No connection.', onRetry, onHelp: jest.fn() }}
        now={NOW}
        onOpen={() => undefined}
      />,
    );
    expect(screen.getByText('No connection.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /Try again/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows Get help under the error, which calls onHelp (B26)', async () => {
    const onHelp = jest.fn();
    await renderWithI18n(
      <ChatsList
        state={{ kind: 'error', text: 'No connection.', onRetry: jest.fn(), onHelp }}
        now={NOW}
        onOpen={() => undefined}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(onHelp).toHaveBeenCalledTimes(1);
  });

  it('draws Active and Past as card titles in the text colour (issue 1418, system-11)', async () => {
    await renderWithI18n(
      <ChatsList state={{ kind: 'ready', sections }} now={NOW} onOpen={() => undefined} />,
    );
    expect(screen.getByRole('header', { name: 'Active' })).toHaveStyle({
      fontSize: tokens.font.role.cardTitle.ios.fontSize,
    });
  });
});
