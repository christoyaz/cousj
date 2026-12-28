// Issue 1418, list E and two list A items: the chat's bar, composer and bubbles, and the initials circles, as the
// boards of M14 and M42 draw them. The names are fictitious.
import { screen } from '@testing-library/react-native';
import { Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { tokens } from '@cousj/design-tokens';
import { renderWithI18n } from '../test/render';
import { ChatHeader } from '../features/chat/components/ChatHeader';
import { Avatar } from '../ui/Avatar';
import { ChatBubble } from '../ui/ChatBubble';
import { ChatComposer } from '../ui/ChatComposer';

const noop = () => undefined;
const NAME = 'Karim Haddad';
const TEXT = 'See you then.';
const style = (node: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(node.props['style'] as ViewStyle & TextStyle);
const hidden = { includeHiddenElements: true } as const;

describe('the chat bar (M42)', () => {
  it('is 64 dp high under the top inset', async () => {
    await renderWithI18n(
      <ChatHeader
        name={NAME}
        verified={false}
        trip={{
          direction: 'to_campus',
          campusCode: 'CST',
          departureAt: new Date('2026-10-12T04:30:00Z'),
        }}
        now={new Date('2026-10-10T04:00:00Z')}
        onBack={noop}
        onOpenPerson={noop}
        onOpenTrip={noop}
      />,
    );
    expect(style(screen.getByTestId('chat-header')).minHeight).toBe(64);
  });
});

describe('the composer (M42)', () => {
  it('is a pill under a divider, with a placeholder and no floating label', async () => {
    await renderWithI18n(<ChatComposer value="" onChangeText={noop} onSend={noop} />);
    expect(style(screen.getByTestId('chat-composer'))).toMatchObject({ borderTopWidth: 1 });
    expect(screen.getByPlaceholderText('Message')).toBeOnTheScreen();
    expect(screen.getByLabelText('Message')).toBeOnTheScreen();
    expect(screen.queryByText('Message', hidden)).toBeNull();
  });

  it('centres the words in a 48 dp pill on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<ChatComposer value="" onChangeText={noop} onSend={noop} />);
    expect(style(screen.getByLabelText('Message'))).toMatchObject({
      minHeight: 48,
      paddingTop: 12,
      paddingBottom: 12,
    });
    jest.restoreAllMocks();
  });
});

describe('a received bubble that can be reported (M42)', () => {
  it('keeps the 48 dp press area around a bubble with its own tail', async () => {
    await renderWithI18n(
      <ChatBubble text={TEXT} author={NAME} time="07:21" mine={false} onReport={noop} />,
    );
    expect(style(screen.getByTestId('chat-bubble-body', hidden))).toMatchObject({
      borderBottomStartRadius: tokens.radius.xs,
    });
    expect(style(screen.getByTestId('chat-bubble-body', hidden))).not.toHaveProperty('minHeight');
  });
});

describe('the initials circle', () => {
  it('has a 48 dp row size and a grey one for a read-only row (M14)', async () => {
    await renderWithI18n(<Avatar name={NAME} size="row" muted />);
    expect(screen.getByTestId('avatar', hidden)).toHaveStyle({
      width: 48,
      height: 48,
      backgroundColor: tokens.color.ext.chatBubbleTheirs,
    });
  });

  it.each([
    ['md', 14],
    ['row', 16],
  ] as const)('sets the initials of the %s circle at %i', async (size, fontSize) => {
    await renderWithI18n(<Avatar name={NAME} size={size} />);
    expect(style(screen.getByText('KH', hidden)).fontSize).toBe(fontSize);
    expect(Platform.OS).toBe('ios');
  });
});
