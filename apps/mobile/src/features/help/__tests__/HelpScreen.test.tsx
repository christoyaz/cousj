// M67 "Help & contact" (05 M67 as amended by S0-125, H1): the bar with Back and the title, the questions first,
// each opening its answer in place, then 07 §5.1's ActionBar: Contact support and "Report a problem with the
// app" under it (the soft pill). While the support address loads, Contact support is busy; with none, a line
// says so and neither button is drawn. A pure screen: the address state and the actions are props.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, type ViewStyle } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { cousjTheme } from '../../../theme/theme';
import { withAlpha } from '../../../ui/colour';
import { RIPPLE } from '../../../ui/state';
import { expectTouchTarget } from '../../../test/touch-target';
import { FAQ } from '../faq';
import { HelpScreen, type HelpScreenProps } from '../screens/HelpScreen';

// The Android ripple is drawn by native view commands, which jest-expo leaves out: record them instead.
jest.mock('react-native/Libraries/Components/View/ViewNativeComponent', () => {
  const actual = jest.requireActual<Record<string, unknown>>(
    'react-native/Libraries/Components/View/ViewNativeComponent',
  );
  return { ...actual, Commands: { hotspotUpdate: jest.fn(), setPressed: jest.fn() } };
});
const { Commands: viewCommands } = jest.requireMock<{
  Commands: { setPressed: jest.Mock };
}>('react-native/Libraries/Components/View/ViewNativeComponent');

const CONTACT = 'Contact support';
const REPORT = 'Report a problem with the app';
const NONE = "The support contact isn't available right now. Please try again later.";
const FIRST_Q = 'How does a ride work?';
const FIRST_A =
  'Drivers offer seats on trips they already make to or from a USJ campus. You ask for a seat on one of them, and the driver accepts or declines. No driver is sent to pick you up.';

function props(over: Partial<HelpScreenProps> = {}): HelpScreenProps {
  return {
    contact: { status: 'ready', available: true },
    onBack: jest.fn(),
    onContact: jest.fn(),
    onReport: jest.fn(),
    ...over,
  };
}

describe('HelpScreen', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  // M67's board: a hairline under each question and its answer, inside the page's 16 dp.
  it('draws a line under each question, below its answer when open', async () => {
    await renderWithI18n(<HelpScreen {...props()} />);
    const hidden = { includeHiddenElements: true } as const;
    for (const { id } of FAQ) {
      expect(screen.getByTestId(`help.faq.${id}-line`, hidden)).toHaveStyle({
        marginStart: 16,
        marginEnd: 16,
        height: 1,
      });
      // 56 dp and the line, the board's 57.
      expect(screen.getByTestId(`help.faq.${id}`)).toHaveStyle({ minHeight: 56 });
    }
    const [first] = FAQ;
    await fireEvent.press(screen.getByRole('button', { name: FIRST_Q }));
    const group = screen.getByTestId(`help.group.${String(first?.id)}`);
    expect(
      group.children.map((child) =>
        typeof child === 'string' ? child : (child.props['testID'] as string),
      ),
    ).toEqual([
      `help.faq.${String(first?.id)}`,
      `help.answer.${String(first?.id)}`,
      `help.faq.${String(first?.id)}-line`,
    ]);
  });

  it('shows the title as a header and a Back button that goes back', async () => {
    const p = props();
    await renderWithI18n(<HelpScreen {...p} />);
    expect(screen.getByRole('header', { name: 'Help & contact' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });

  it('says where reports go and how soon they are answered (the student, 24 Dec)', async () => {
    await renderWithI18n(<HelpScreen {...props()} />);
    const line = screen.getByText(/^Report a problem or a person to/);
    // The words are unchanged, and a screen reader hears them without the joiners.
    expect(line).toHaveProp(
      'accessibilityLabel',
      'Report a problem or a person to privacy@demo.usj.test. We answer within 2 working days.',
    );
    // The address holds together: nothing may break it around its "@" or its dots.
    expect(line).toHaveTextContent(
      /privacy\u2060@\u2060demo\u2060\.\u2060usj\u2060\.\u2060test\. /,
    );
  });

  it('lists every question, closed, each a button with its expanded state', async () => {
    await renderWithI18n(<HelpScreen {...props()} />);
    expect(FAQ.length).toBeGreaterThanOrEqual(5);
    for (const question of screen.getAllByTestId(/^help\.faq\.[a-zA-Z]+$/)) {
      expect(question.props.accessibilityRole).toBe('button');
      expect(question.props.accessibilityState).toMatchObject({ expanded: false });
    }
    expect(screen.getAllByTestId(/^help\.faq\.[a-zA-Z]+$/)).toHaveLength(FAQ.length);
    expect(screen.queryByText(FIRST_A)).toBeNull();
  });

  it('opens an answer in place, and closes it again', async () => {
    await renderWithI18n(<HelpScreen {...props()} />);
    const question = screen.getByRole('button', { name: FIRST_Q });
    await fireEvent.press(question);
    expect(screen.getByText(FIRST_A)).toBeTruthy();
    expect(screen.getByRole('button', { name: FIRST_Q }).props.accessibilityState).toMatchObject({
      expanded: true,
    });
    await fireEvent.press(screen.getByRole('button', { name: FIRST_Q }));
    expect(screen.queryByText(FIRST_A)).toBeNull();
  });

  it('keeps several answers open at once', async () => {
    await renderWithI18n(<HelpScreen {...props()} />);
    const [first, second] = screen.getAllByTestId(/^help\.faq\.[a-zA-Z]+$/);
    if (first === undefined || second === undefined) throw new Error('two questions expected');
    await fireEvent.press(first);
    await fireEvent.press(second);
    expect(screen.getAllByTestId(/^help\.answer\./)).toHaveLength(2);
  });

  it('gives each question a touch target of at least 48 dp', async () => {
    await renderWithI18n(<HelpScreen {...props()} />);
    for (const question of screen.getAllByTestId(/^help\.faq\.[a-zA-Z]+$/))
      expectTouchTarget(question);
  });

  it('puts Contact support, then Report a problem, at the bottom, each calling its own action', async () => {
    const p = props();
    await renderWithI18n(<HelpScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: CONTACT }));
    await fireEvent.press(screen.getByRole('button', { name: REPORT }));
    expect(p.onContact).toHaveBeenCalledTimes(1);
    expect(p.onReport).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('help.bar-primary')).toBeTruthy();
    expect(screen.getByTestId('help.bar-text')).toBeTruthy();
  });

  it('keeps Contact support busy while the address loads, and Report a problem off', async () => {
    const p = props({ contact: { status: 'loading' } });
    await renderWithI18n(<HelpScreen {...p} />);
    expect(screen.getByRole('button', { name: CONTACT }).props.accessibilityState).toMatchObject({
      busy: true,
      disabled: true,
    });
    expect(screen.getByRole('button', { name: REPORT }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it('says the contact is not available, with no buttons, when there is no address', async () => {
    await renderWithI18n(
      <HelpScreen {...props({ contact: { status: 'ready', available: false } })} />,
    );
    expect(screen.getByText(NONE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: CONTACT })).toBeNull();
    expect(screen.queryByRole('button', { name: REPORT })).toBeNull();
    // The questions still work.
    expect(screen.getByRole('button', { name: FIRST_Q })).toBeTruthy();
  });

  // Review round 1 (cross-checked): the board's six questions, their heading, the line said when it replaces
  // the buttons (WCAG 4.1.3), and a pressed state on each question.
  it("lists the board's six questions (S11-Settings F2), then the guide's six, under the Questions heading", async () => {
    await renderWithI18n(<HelpScreen {...props()} />);
    expect(screen.getByRole('header', { name: 'Questions' })).toBeTruthy();
    expect(
      screen
        .getAllByTestId(/^help\.faq\.[a-zA-Z]+$/)
        .map((question) => question.props.accessibilityLabel as string),
    ).toEqual([
      'How does a ride work?',
      'Who can see where I live?',
      'Can I cancel a ride?',
      "What if my driver doesn't come?",
      'Why was my request declined?',
      'How do I stop offering rides?',
      'What is the Verified mark?',
      'Can others see my phone number?',
      'Does CoUSJ follow my location?',
      'What if I am in danger?',
      'How do I block or report someone?',
      'How do I get my data or delete my account?',
    ]);
  });

  it('says the line when it replaces the buttons: a polite live region, and once on iOS', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
    let show: (contact: HelpScreenProps['contact']) => void = () => undefined;
    function Harness() {
      const [contact, setContact] = useState<HelpScreenProps['contact']>({ status: 'loading' });
      show = setContact;
      return <HelpScreen {...props({ contact })} />;
    }
    await renderWithI18n(<Harness />);
    expect(announce).not.toHaveBeenCalled();
    await act(async () => {
      show({ status: 'ready', available: false });
      await Promise.resolve();
    });
    expect(screen.getByTestId('help.unavailable.region').props.accessibilityLiveRegion).toBe(
      'polite',
    );
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(NONE, { queue: true });
    // Once: opening questions renders the screen again, and says nothing more (review round 2).
    await fireEvent.press(screen.getByRole('button', { name: FIRST_Q }));
    await fireEvent.press(screen.getByRole('button', { name: 'Can I cancel a ride?' }));
    expect(announce).toHaveBeenCalledTimes(1);
    announce.mockRestore();
  });

  // Pressable keeps its pressed state from the responder events, as a finger on the glass sends them.
  const touch = {
    persist: () => undefined,
    currentTarget: 1,
    nativeEvent: { timestamp: 0, pageX: 0, pageY: 0, touches: [], changedTouches: [] },
  };
  const question = () => screen.getByTestId('help.faq.howRideWorks');
  const fill = () => StyleSheet.flatten(question().props.style as ViewStyle).backgroundColor;
  // Pressable keeps a short press pressed for its minimum press time (130 ms) before letting go.
  const settlePress = () => act(() => jest.advanceTimersByTime(130));

  it('gives each question the ripple on Android, and no painted colour under it while pressed', async () => {
    jest.useFakeTimers();
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<HelpScreen {...props()} />);
    // Pressable hands android_ripple to the native view as its ripple background.
    expect(question().props.nativeBackgroundAndroid).toMatchObject({
      type: 'RippleAndroid',
      borderless: false,
    });
    viewCommands.setPressed.mockClear();
    await fireEvent(question(), 'responderGrant', touch);
    expect(viewCommands.setPressed).toHaveBeenLastCalledWith(expect.anything(), true);
    expect(fill()).toBeUndefined();
    await fireEvent(question(), 'responderRelease', touch);
    await settlePress();
    expect(viewCommands.setPressed).toHaveBeenLastCalledWith(expect.anything(), false);
  });

  it('paints the ripple colour on iOS while a question is pressed, and nothing once released', async () => {
    jest.useFakeTimers();
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(<HelpScreen {...props()} />);
    expect(fill()).toBeUndefined();
    await fireEvent(question(), 'responderGrant', touch);
    expect(fill()).toBe(withAlpha(cousjTheme.colors.onSurface, RIPPLE));
    await fireEvent(question(), 'responderRelease', touch);
    await settlePress();
    expect(fill()).toBeUndefined();
  });
});

// The user guide's own questions that the help page answers too (docs/ug/09-faq.md, Part A).
describe('HelpScreen: the questions after the board’s six', () => {
  it.each([
    ['What is the Verified mark?', /completed a ride that started with the pickup code/],
    ['Can others see my phone number?', /use the chat/],
    ['Does CoUSJ follow my location?', /no background location permission/],
    ['What if I am in danger?', /call 112 \(police\), 140 \(Red Cross\) or 125 \(Civil Defence\)/],
    ['How do I block or report someone?', /person card/],
    ['How do I get my data or delete my account?', /Privacy centre/],
  ])('answers "%s"', async (question, answer) => {
    await renderWithI18n(<HelpScreen {...props()} />);
    expect(screen.queryByText(answer)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: question }));
    expect(screen.getByText(answer)).toBeTruthy();
  });
});

// The contest window is a server setting (contest.window; 3 minutes in the demo): the answer says the real one.
// It ends with 05 M49's line, which the Help FAQ holds (S0-131).
describe('the answer about a driver who did not come', () => {
  it.each([
    [1440, /can contest it within 24 h\. Counts only: nothing happens automatically\.$/],
    [3, /can contest it within 3 min\. Counts only: nothing happens automatically\.$/],
    [null, /can contest it for a limited time\. Counts only: nothing happens automatically\.$/],
  ])('with a window of %s minutes', async (contestMinutes, end) => {
    await renderWithI18n(<HelpScreen {...props({ contestMinutes })} />);
    await fireEvent.press(screen.getByTestId('help.faq.driverNoShow'));
    expect(screen.getByText(end)).toBeOnTheScreen();
  });
});
