// ConversationRow (05 M14, S0-119): one row of the Chats tab, two lines like a messaging app. The 40 dp
// initials avatar (07's size.avatar.md), the full name with the Verified check only when earned and the
// time of the last message at the end of line 1; the last message on line 2 ("You: " for mine), in the
// stronger weight with the red count while unread; a read-only row greyed (the time too, even while
// unread), starting "Read-only · ". The whole row is one button read as one. It takes preformatted strings; the Chats screen (M14) writes them.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, isHiddenFromAccessibility, screen } from '@testing-library/react-native';
import { StyleSheet, type TextStyle } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { ConversationRow, type ConversationRowProps } from '../index';

// The shell's TabsLayout reads the boot gate (B25 part 3 review round 1), whose cache is AsyncStorage, and the
// barrel's Chats screen reaches the client and its session store (AsyncStorage) too.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
// The shell registers push at each boot (B25): a registrar that does nothing here (test/push-stub.ts).
jest.mock(
  '../../../lib/push-native',
  () => jest.requireActual<{ pushNativeStub: object }>('../../../test/push-stub').pushNativeStub,
);

const { sys } = tokens.color;
const ID = 'conversation-row';
const hidden = { includeHiddenElements: true } as const;
const base: ConversationRowProps = {
  name: 'Karim Haddad',
  verified: true,
  time: '07:12',
  message: "I'll be at the bus stop at 07:40",
  mine: false,
  unreadCount: 0,
  readOnly: false,
  onPress: () => undefined,
};
const styleOf = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID, hidden).props['style'] as TextStyle);

describe('ConversationRow (05 M14, S0-119)', () => {
  it('is one button read as the name, Verified, the last message and the time', async () => {
    const onPress = jest.fn();
    await renderWithI18n(<ConversationRow {...base} onPress={onPress} />);
    const row = screen.getByRole('button', {
      name: "Karim Haddad, Verified, I'll be at the bus stop at 07:40, 07:12",
    });
    await fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
    expectTouchTarget(row);
  });

  // A member's full name shows in every ride context, so it may wrap once; the message is a preview.
  it('puts the name and the time on line 1 and the last message on line 2', async () => {
    await renderWithI18n(<ConversationRow {...base} />);
    const name = screen.getByText('Karim Haddad', hidden);
    const message = screen.getByText(base.message, hidden);
    expect(name).toHaveProp('numberOfLines', 2);
    expect(message).toHaveProp('numberOfLines', 1);
    expect(screen.getByTestId(`${ID}-line1`, hidden)).toContainElement(
      screen.getByText('07:12', hidden),
    );
    expect(screen.getByTestId(`${ID}-line1`, hidden)).toContainElement(name);
    expect(screen.getByTestId(`${ID}-line2`, hidden)).toContainElement(message);
  });

  it('draws the 40 dp initials avatar (size.avatar.md), which the screen reader skips', async () => {
    await renderWithI18n(<ConversationRow {...base} />);
    const avatar = screen.getByTestId(`${ID}-avatar`, hidden);
    expect(avatar).toHaveStyle({ width: tokens.size.avatarMd, height: tokens.size.avatarMd });
    expect(isHiddenFromAccessibility(avatar)).toBe(true);
    expect(screen.getByText('KH', hidden)).toBeTruthy();
  });

  it('shows the Verified check after the name only when verified, and never says it otherwise', async () => {
    await renderWithI18n(<ConversationRow {...base} testID="earned" />);
    expect(screen.getByTestId('earned-verified', hidden)).toBeTruthy();
    await renderWithI18n(
      <ConversationRow {...base} name="Jad Tannous" verified={false} testID="new" />,
    );
    expect(screen.queryByTestId('new-verified', hidden)).toBeNull();
    expect(
      screen.getByRole('button', { name: "Jad Tannous, I'll be at the bus stop at 07:40, 07:12" }),
    ).toBeOnTheScreen();
  });

  it('keeps the check at the end of the name’s last line', async () => {
    await renderWithI18n(<ConversationRow {...base} testID="earned" />);
    const name = screen.getByTestId('earned-name', hidden);
    expect(name.parent).toHaveStyle({ alignItems: 'flex-end' });
  });

  it('starts my last message with "You: "', async () => {
    await renderWithI18n(
      <ConversationRow {...base} message="See you tomorrow" mine time="Yesterday" />,
    );
    expect(screen.getByText('You: See you tomorrow')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: 'Karim Haddad, Verified, You: See you tomorrow, Yesterday',
      }),
    ).toBeOnTheScreen();
  });

  it('says the unread count, shows it in the red badge and writes the message in the stronger weight', async () => {
    await renderWithI18n(<ConversationRow {...base} unreadCount={1} testID="new" />);
    expect(
      screen.getByRole('button', {
        name: "Karim Haddad, Verified, 1 unread, I'll be at the bus stop at 07:40, 07:12",
      }),
    ).toBeOnTheScreen();
    // The row's name reads the count, so the badge itself is hidden (CountBadge without a name).
    const badge = screen.getByTestId('new-unread', hidden);
    expect(isHiddenFromAccessibility(badge)).toBe(true);
    expect(badge).toHaveStyle({ backgroundColor: sys.error, color: sys.onError });
    expect(screen.getByText('1', hidden)).toBeTruthy();
    const strong = styleOf('new-message');
    expect(strong.fontWeight).toBe(tokens.font.role.cardTitle.ios.fontWeight);
    expect(strong.color).toBe(sys.onSurface);
    expect(styleOf('new-time').color).toBe(sys.primary);

    await renderWithI18n(<ConversationRow {...base} testID="read" />);
    expect(screen.queryByTestId('read-unread', hidden)).toBeNull();
    const plain = styleOf('read-message');
    expect(plain.fontWeight).toBe(tokens.font.role.body.ios.fontWeight);
    expect(plain.color).toBe(sys.onSurfaceVariant);
    expect(styleOf('read-time').color).toBe(sys.onSurfaceVariant);
  });

  it('caps the badge at "9+" and still says the whole count', async () => {
    await renderWithI18n(<ConversationRow {...base} unreadCount={12} />);
    expect(screen.getByText('9+', hidden)).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: "Karim Haddad, Verified, 12 unread, I'll be at the bus stop at 07:40, 07:12",
      }),
    ).toBeOnTheScreen();
  });

  it('greys a read-only row and starts its last message with "Read-only · "', async () => {
    await renderWithI18n(
      <ConversationRow
        {...base}
        name="Maya Khoury"
        message="Thanks, have a good day!"
        time="Fri"
        readOnly
        testID="past"
      />,
    );
    expect(screen.getByText('Read-only · Thanks, have a good day!')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', {
        name: 'Maya Khoury, Verified, Read-only · Thanks, have a good day!, Fri',
      }),
    ).toBeOnTheScreen();
    expect(styleOf('past-name').color).toBe(sys.onSurfaceVariant);
    expect(styleOf('past-message').color).toBe(sys.onSurfaceVariant);
  });

  it('greys a read-only row that still has unread messages, keeping the stronger weight and the count', async () => {
    // A chat turns read-only (03 §3.15) with a message possibly still unread: every text is grey, the
    // time too; the stronger weight and the red count still say "unread".
    await renderWithI18n(<ConversationRow {...base} unreadCount={2} readOnly testID="past" />);
    expect(styleOf('past-name').color).toBe(sys.onSurfaceVariant);
    expect(styleOf('past-time').color).toBe(sys.onSurfaceVariant);
    const message = styleOf('past-message');
    expect(message.color).toBe(sys.onSurfaceVariant);
    expect(message.fontWeight).toBe(tokens.font.role.cardTitle.ios.fontWeight);
    expect(screen.getByTestId('past-unread', hidden)).toHaveStyle({ backgroundColor: sys.error });
    expect(
      screen.getByRole('button', {
        name: "Karim Haddad, Verified, 2 unread, Read-only · I'll be at the bus stop at 07:40, 07:12",
      }),
    ).toBeOnTheScreen();
  });

  it("writes an open row's name in the ink colour", async () => {
    await renderWithI18n(<ConversationRow {...base} testID="open" />);
    expect(styleOf('open-name').color).toBe(sys.onSurface);
  });

  it('keeps "You: " after "Read-only · " on my last message in a read-only row', async () => {
    await renderWithI18n(<ConversationRow {...base} message="Thanks!" mine readOnly />);
    expect(screen.getByText('Read-only · You: Thanks!')).toBeOnTheScreen();
  });

  it('has no tinted background', async () => {
    await renderWithI18n(<ConversationRow {...base} unreadCount={2} />);
    expect(styleOf(ID).backgroundColor).toBeUndefined();
  });
});
