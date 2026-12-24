// NotificationRow (05 M43, S0-121): one row of the inbox. A 40 dp disc for its kind (the teal check only for
// good news), the title on one full-width line, the description on the second line with the time at its
// end, the navy dot at the row's end while it is new, no tinted background. The whole row is one button
// whose name reads it as one. It takes preformatted strings; the inbox screen (M43) writes them.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet, type TextStyle } from 'react-native';
import { renderWithI18n, visibleTexts } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { NotificationRow, type NotificationRowProps } from './NotificationRow';

const { sys, ext } = tokens.color;
const ID = 'notification-row';
const hidden = { includeHiddenElements: true } as const;
const base: NotificationRowProps = {
  icon: 'pin.other',
  title: 'Maya Khoury asks for a seat',
  description: 'Mon 12 Oct · to CST',
  time: '07:05',
  unread: false,
  onPress: () => undefined,
};
const styleOf = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID, hidden).props['style'] as TextStyle);

describe('NotificationRow (05 M43, S0-121)', () => {
  it('is one button read as the title, the description and the time', async () => {
    const onPress = jest.fn();
    await renderWithI18n(<NotificationRow {...base} onPress={onPress} />);
    const row = screen.getByRole('button', {
      name: 'Maya Khoury asks for a seat, Mon 12 Oct · to CST, 07:05',
    });
    await fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
    expectTouchTarget(row);
  });

  it('says "Unread" first and shows the navy dot while the row is new', async () => {
    await renderWithI18n(<NotificationRow {...base} unread />);
    expect(
      screen.getByRole('button', {
        name: 'Unread, Maya Khoury asks for a seat, Mon 12 Oct · to CST, 07:05',
      }),
    ).toBeOnTheScreen();
    expect(styleOf(`${ID}-dot`)).toMatchObject({ backgroundColor: sys.primary });
  });

  // The review of B25: the dot keeps its place once read (every time ends on one edge), so the test
  // reads its fill, not only whether a testID is there.
  it('keeps the place of the dot with no fill once read', async () => {
    await renderWithI18n(<NotificationRow {...base} />);
    expect(styleOf(`${ID}-dot`)).toMatchObject({
      width: tokens.space['2'],
      height: tokens.space['2'],
    });
    expect(styleOf(`${ID}-dot`).backgroundColor).toBeUndefined();
  });

  it('writes the title of a new row in the cardTitle weight, of a read one in the body weight', async () => {
    await renderWithI18n(<NotificationRow {...base} unread testID="new" />);
    const strong = styleOf('new-title');
    await renderWithI18n(<NotificationRow {...base} testID="old" />);
    const plain = styleOf('old-title');
    expect(strong.fontWeight).toBe(tokens.font.role.cardTitle.ios.fontWeight);
    expect(plain.fontWeight).toBe(tokens.font.role.body.ios.fontWeight);
  });

  it('keeps the title and the description on one line each, the time beside the description', async () => {
    await renderWithI18n(<NotificationRow {...base} />);
    expect(screen.getByText(base.title)).toHaveProp('numberOfLines', 1);
    expect(screen.getByText(base.description ?? '')).toHaveProp('numberOfLines', 1);
    expect(screen.getByText('07:05').parent).toBe(screen.getByText(base.description ?? '').parent);
  });

  it('writes a staff message in full under the second line, and reads it with the row', async () => {
    const message = 'Please do not travel with this driver today; arrange another way home.';
    await renderWithI18n(<NotificationRow {...base} message={message} />);
    expect(screen.getByText(message)).not.toHaveProp('numberOfLines');
    expect(
      screen.getByRole('button', {
        name: `Maya Khoury asks for a seat, Mon 12 Oct · to CST, ${message}, 07:05`,
      }),
    ).toBeOnTheScreen();
  });

  it('draws the 40 dp disc in the neutral tone, and teal only for good news', async () => {
    await renderWithI18n(<NotificationRow {...base} testID="plain" />);
    expect(styleOf('plain-disc')).toMatchObject({
      width: tokens.size.avatarMd,
      height: tokens.size.avatarMd,
      backgroundColor: sys.elevation.level3,
    });
    await renderWithI18n(<NotificationRow {...base} icon="status.ok" goodNews testID="good" />);
    expect(styleOf('good-disc')).toMatchObject({ backgroundColor: ext.tealWash });
  });

  it('reads the spoken form of the description when one is given', async () => {
    await renderWithI18n(
      <NotificationRow
        {...base}
        description="Pickup 07:39 – 07:43 with Karim Haddad"
        descriptionSpoken="Pickup between 07:39 and 07:43 with Karim Haddad"
      />,
    );
    expect(
      screen.getByRole('button', {
        name: 'Maya Khoury asks for a seat, Pickup between 07:39 and 07:43 with Karim Haddad, 07:05',
      }),
    ).toBeOnTheScreen();
  });

  it('has no description line when there is none, and keeps the time', async () => {
    const generic = { ...base, title: 'Trip update', description: undefined };
    await renderWithI18n(<NotificationRow {...generic} />);
    expect(screen.getByRole('button', { name: 'Trip update, 07:05' })).toBeOnTheScreen();
    // The first text is the disc's glyph (the icon font).
    expect(visibleTexts().slice(1)).toEqual(['Trip update', '07:05']);
  });

  it('has no tinted background', async () => {
    await renderWithI18n(<NotificationRow {...base} unread />);
    expect(styleOf(ID).backgroundColor).toBeUndefined();
  });
});
