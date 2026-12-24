// M06 "Before you start" (05 §5 M06, S0-78): one page, the terms in an outlined box that scrolls on its
// own, two tick boxes, Continue (disabled until both are ticked) and Sign out. A pure screen: the texts and
// the two actions are props. Queried by role and name; the texts of the terms are fictitious test data.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import type { TestInstance } from 'test-renderer';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget, touchTarget } from '../../../test/touch-target';
import { CharterScreen, type LegalText } from '../screens/CharterScreen';

const { sys } = tokens.color;
const TITLE = 'Before you start';
const LINE = 'Please review the terms and conditions below before you continue.';
const TERMS_TITLE = 'Terms and conditions';
const ACCEPT = 'I accept the terms and conditions';
const ADULT = "I'm 18 or older";
const CONTINUE = 'Continue';
const SIGN_OUT = 'Sign out';
const TERMS: LegalText[] = [
  { title: 'Test charter', bodyMd: 'Test point one.\n\nTest point two.' },
  { title: 'Test privacy notice', bodyMd: 'Test privacy line.' },
];

const box = (name: string) => screen.getByRole('checkbox', { name });
const button = (name: string) => screen.getByRole('button', { name });
/** The row Paper draws inside the checkbox: the box that holds the label and the tick box. */
const rowOf = (control: TestInstance) => control.children[0] as TestInstance;
const show = (props: Partial<Parameters<typeof CharterScreen>[0]> = {}) =>
  renderWithI18n(
    <CharterScreen documents={TERMS} onContinue={jest.fn()} onSignOut={jest.fn()} {...props} />,
  );

describe('CharterScreen: M06, the first-run page (S0-78)', () => {
  it('heads the page with the brand headline in navy and the small grey line', async () => {
    await show();
    expect(screen.getByRole('header', { name: TITLE })).toHaveStyle({
      ...tokens.font.brand.headline,
      color: sys.primary,
    });
    expect(screen.getByText(LINE)).toHaveStyle({
      fontSize: tokens.font.role.caption.ios.fontSize,
      color: sys.onSurfaceVariant,
    });
  });

  it('shows each document in the outlined box, its title a header, in the order given', async () => {
    await show();
    expect(screen.getByTestId('charter-terms-box')).toHaveStyle({
      borderWidth: 1,
      borderColor: sys.outline,
      borderRadius: tokens.radius.md,
      // The boards' proportions: the box takes three parts of the free height, the blank space under
      // the tick boxes one (M06, Android: 330 dp and 118 dp).
      flex: 3,
      // At a large text size the box keeps a height and the page scrolls instead.
      minHeight: 2 * tokens.layout.listRowTwoLine,
      marginHorizontal: tokens.space['6'],
    });
    expect(screen.getByTestId('charter-spacer')).toHaveStyle({ flex: 1 });
    expect(screen.getByRole('header', { name: 'Test charter' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Test privacy notice' })).toBeOnTheScreen();
    expect(visibleTexts().filter((text) => text.startsWith('Test'))).toEqual([
      'Test charter',
      'Test point one.',
      'Test point two.',
      'Test privacy notice',
      'Test privacy line.',
    ]);
    // A region a screen reader can enter: the box is not one element that hides its texts.
    expect(screen.getByTestId('charter-terms').props.accessible).not.toBe(true);
  });

  it('the terms are a named scroll view of their own, its bar always shown, under a bold title', async () => {
    await show();
    const terms = screen.getByTestId('charter-terms');
    expect(terms.type).toBe('RCTScrollView');
    expect(terms).toHaveProp('persistentScrollbar', true);
    expect(terms).toHaveProp('nestedScrollEnabled', true);
    expect(terms).toHaveProp('accessibilityLabel', TERMS_TITLE);
    expect(within(terms).getByRole('header', { name: TERMS_TITLE })).toBeOnTheScreen();
  });

  it('the terms never size the box: they fill it out of the flow and scroll inside it', async () => {
    // On the device a long text grew the box to 752 dp and pushed the tick boxes and Continue below the
    // screen: in the page's scroll view the box was sized by its text. Laid over the box, out of the
    // flow, the terms scroll inside it, and the box's height comes only from flex 3 and its minimum.
    await show();
    const terms = screen.getByTestId('charter-terms');
    const style = (StyleSheet.flatten(terms.props.style) ?? {}) as ViewStyle;
    // Out of the flow, so the text adds nothing to the box's own height...
    expect(style.position).toBe('absolute');
    // ...and pinned to all four edges, so the terms fill the box whatever logical way the edges are written
    // (`inset`, the `insetBlock*` and `insetInline*` keys, or top, bottom, start and end); the physical
    // left and right do not count, since the lint forbids them.
    const pinned = (...sides: (keyof ViewStyle)[]) =>
      style.inset === 0 || sides.some((side) => style[side] === 0);
    expect({
      top: pinned('top', 'insetBlock', 'insetBlockStart'),
      bottom: pinned('bottom', 'insetBlock', 'insetBlockEnd'),
      start: pinned('start', 'insetInline', 'insetInlineStart'),
      end: pinned('end', 'insetInline', 'insetInlineEnd'),
    }).toEqual({ top: true, bottom: true, start: true, end: true });
    // The terms are the box's only content: nothing else in it can size it.
    expect(screen.getByTestId('charter-terms-box').children).toEqual([terms]);
  });

  it('draws "Terms and conditions" larger and in ink, each document title smaller and navy', async () => {
    await show();
    const { cardTitle, sectionTitle } = tokens.font.role;
    expect(screen.getByRole('header', { name: TERMS_TITLE })).toHaveStyle({
      fontSize: cardTitle.ios.fontSize,
      fontWeight: cardTitle.ios.fontWeight,
      color: sys.onSurface,
    });
    for (const name of ['Test charter', 'Test privacy notice']) {
      expect(screen.getByRole('header', { name })).toHaveStyle({
        fontSize: sectionTitle.ios.fontSize,
        fontWeight: sectionTitle.ios.fontWeight,
        color: sys.primary,
      });
    }
    expect(cardTitle.ios.fontSize).toBeGreaterThan(sectionTitle.ios.fontSize);
  });

  it('the tick boxes sit under the box, then blank space, then Continue at 48 dp and full width', async () => {
    await show();
    const page = screen.getByTestId('charter');
    const order = ['charter-terms-box', 'charter-ticks', 'charter-spacer', 'charter-actions'];
    const found = within(page)
      .getAllByTestId(/^charter-(terms-box|ticks|spacer|actions)$/)
      .map((node) => node.props.testID as string);
    expect(found).toEqual(order);
    expect(touchTarget(button(CONTINUE)).height).toBe(tokens.size.buttonMd);
    expect(screen.getByTestId('charter-continue-wrap')).toHaveStyle({ alignSelf: 'stretch' });
  });

  it('the page scrolls when a large text does not fit, and fills the screen when it does', async () => {
    await show();
    const page = screen.getByTestId('charter');
    expect(page.type).toBe('RCTScrollView');
    expect(page).toHaveStyle({ flex: 1, backgroundColor: sys.surface });
    expect(StyleSheet.flatten(page.props.contentContainerStyle as ViewStyle)).toMatchObject({
      flexGrow: 1,
    });
  });

  it('has two tick boxes, unticked, in 36 dp rows that keep a 48 dp target', async () => {
    await show();
    for (const name of [ACCEPT, ADULT]) {
      expect(box(name)).not.toBeChecked();
      expectTouchTarget(box(name));
      expect(touchTarget(box(name)).height).toBe(tokens.size.touchMin);
      expect(rowOf(box(name))).toHaveStyle({ minHeight: 36, paddingVertical: 0 });
    }
  });

  it('keeps Continue disabled until both boxes are ticked, then calls onContinue once', async () => {
    const onContinue = jest.fn();
    await show({ onContinue });
    expect(button(CONTINUE)).toBeDisabled();
    await fireEvent.press(button(CONTINUE));
    await fireEvent.press(box(ACCEPT));
    expect(box(ACCEPT)).toBeChecked();
    expect(button(CONTINUE)).toBeDisabled();
    await fireEvent.press(button(CONTINUE));
    expect(onContinue).not.toHaveBeenCalled();
    await fireEvent.press(box(ADULT));
    expect(button(CONTINUE)).toBeEnabled();
    expectTouchTarget(button(CONTINUE));
    await fireEvent.press(button(CONTINUE));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('disables Continue again when a box is unticked', async () => {
    await show();
    await fireEvent.press(box(ACCEPT));
    await fireEvent.press(box(ADULT));
    await fireEvent.press(box(ADULT));
    expect(button(CONTINUE)).toBeDisabled();
  });

  it('Sign out is a text button, always enabled, and only calls onSignOut', async () => {
    const onContinue = jest.fn();
    const onSignOut = jest.fn();
    await show({ onContinue, onSignOut });
    expect(button(SIGN_OUT)).toBeEnabled();
    expectTouchTarget(button(SIGN_OUT));
    expect(screen.getByText(SIGN_OUT)).toHaveStyle({ color: tokens.color.ext.link });
    await fireEvent.press(button(SIGN_OUT));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('while submitting, Continue is busy and disabled and the boxes are locked', async () => {
    const onContinue = jest.fn();
    await show({ onContinue, submitting: true });
    expect(button(CONTINUE)).toBeBusy();
    expect(button(CONTINUE)).toBeDisabled();
    expect(box(ACCEPT)).toBeDisabled();
    expect(box(ADULT)).toBeDisabled();
    await fireEvent.press(button(CONTINUE));
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('reads top to bottom: the boxes, then Continue, then Sign out; no step and no error', async () => {
    await show();
    expect(
      visibleTexts().filter((text) => !text.startsWith('Test') && !/^\p{Co}+$/u.test(text)),
    ).toEqual([TITLE, LINE, TERMS_TITLE, ACCEPT, ADULT, CONTINUE, SIGN_OUT]);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows no hard-coded text under the pseudo-locale (05 §13.2)', async () => {
    await renderWithI18n(
      <CharterScreen documents={TERMS} onContinue={jest.fn()} onSignOut={jest.fn()} />,
      { pseudo: true },
    );
    // The terms are the caller's data; every other word is a key of the catalogue.
    const own = visibleTexts().filter(
      (text) => !/^\p{Co}+$/u.test(text) && !text.startsWith('Test'),
    );
    expect(own).toHaveLength(7);
    for (const text of own) expect(text).toMatch(/^\[[^A-Za-z]*\]$/);
  });
});
