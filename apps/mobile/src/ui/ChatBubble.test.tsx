// ChatBubble (07 §5.8, S0-120): mine at the end in the navy tint with a 4 dp end-bottom corner, theirs at the
// start in the received grey; one focusable element read "Karim Haddad, 07:21: I'm at the pickup", the time
// under it; my message's state (sending, sent, failed with Retry, 05 M42). Plain text only.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n, visibleTexts } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { ChatBubble } from './ChatBubble';

const { sys, ext } = tokens.color;
const THEIRS = 'Karim Haddad, 18:31: Perfect, see you tomorrow!';

describe('ChatBubble (07 §5.8)', () => {
  it('draws theirs at the start in the received grey, read as one element with the name and the time', async () => {
    await renderWithI18n(
      <ChatBubble
        text="Perfect, see you tomorrow!"
        author="Karim Haddad"
        time="18:31"
        mine={false}
      />,
    );
    const bubble = screen.getByRole('text', { name: THEIRS });
    expect(bubble).toHaveStyle({
      backgroundColor: ext.chatBubbleTheirs,
      borderRadius: tokens.radius.lg,
      maxWidth: '80%',
    });
    expect(bubble).not.toHaveStyle({ borderBottomEndRadius: tokens.radius.xs });
    expect(screen.getByText('Perfect, see you tomorrow!')).toHaveStyle({ color: sys.onSurface });
    expect(screen.getByTestId('chat-bubble')).toHaveStyle({ alignItems: 'flex-start' });
    expect(visibleTexts()).toContain('18:31');
  });

  it('draws mine at the end in the navy tint with the 4 dp end-bottom corner, and says it was sent', async () => {
    await renderWithI18n(
      <ChatBubble text="I'm at the pickup" author="You" time="07:38" mine state="sent" />,
    );
    const bubble = screen.getByRole('text', { name: "You, 07:38: I'm at the pickup, Sent" });
    expect(bubble).toHaveStyle({
      backgroundColor: sys.primaryContainer,
      borderBottomEndRadius: tokens.radius.xs,
    });
    expect(screen.getByText("I'm at the pickup")).toHaveStyle({ color: sys.onPrimaryContainer });
    expect(screen.getByTestId('chat-bubble')).toHaveStyle({ alignItems: 'flex-end' });
    expect(screen.getByTestId('chat-bubble-sent', { includeHiddenElements: true })).toBeTruthy();
  });

  // The review of B35: the bubble's name already says the time and the state, so the row under it is
  // hidden from the screen reader and the message is read once.
  it('hides the time and the state under the bubble from the screen reader', async () => {
    await renderWithI18n(
      <ChatBubble text="I'm at the pickup" author="You" time="07:38" mine state="sent" />,
    );
    expect(screen.queryByText('07:38')).toBeNull();
    expect(screen.queryByTestId('chat-bubble-sent')).toBeNull();
    expect(screen.getByText('07:38', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('chat-bubble-sent', { includeHiddenElements: true })).toBeTruthy();
  });

  it('says a message is still being sent, with the clock', async () => {
    await renderWithI18n(
      <ChatBubble text="On my way" author="You" time="07:31" mine state="sending" />,
    );
    expect(screen.getByRole('text', { name: 'You, 07:31: On my way, Sending' })).toBeOnTheScreen();
    expect(screen.getByTestId('chat-bubble-sending', { includeHiddenElements: true })).toBeTruthy();
  });

  it('says the other member read my message, with the double check (B35 3d)', async () => {
    await renderWithI18n(
      <ChatBubble text="On my way" author="You" time="07:31" mine state="read" />,
    );
    expect(screen.getByRole('text', { name: 'You, 07:31: On my way, Read' })).toBeOnTheScreen();
    expect(screen.getByTestId('chat-bubble-read', { includeHiddenElements: true })).toBeTruthy();
  });

  it('offers Retry on a failed message, a 48 dp button of its own', async () => {
    const onRetry = jest.fn();
    await renderWithI18n(
      <ChatBubble
        text="On my way"
        author="You"
        time="07:31"
        mine
        state="failed"
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole('text', { name: 'You, 07:31: On my way, Not sent' })).toBeOnTheScreen();
    const retry = screen.getByRole('button', { name: 'Retry' });
    expectTouchTarget(retry);
    await fireEvent.press(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('marks a quick reply with its icon', async () => {
    await renderWithI18n(
      <ChatBubble text="5 min late" author="Karim Haddad" time="07:20" mine={false} quickReply />,
    );
    expect(
      screen.getByTestId('chat-bubble-quick-reply', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('shows markup as the text it is (PT-XSS)', async () => {
    const payload = '<script>alert(1)</script><b>hi</b>';
    await renderWithI18n(
      <ChatBubble text={payload} author="Maya Khoury" time="09:00" mine={false} />,
    );
    expect(screen.getByText(payload)).toBeOnTheScreen();
  });

  it('writes the message in the body role and the time in the caption role', async () => {
    await renderWithI18n(
      <ChatBubble text="On my way" author="Karim Haddad" time="07:31" mine={false} />,
    );
    expect(screen.getByText('On my way')).toHaveStyle({
      fontSize: tokens.font.role.body.ios.fontSize,
    });
    expect(screen.getByText('07:31', { includeHiddenElements: true })).toHaveStyle({
      fontSize: tokens.font.role.caption.ios.fontSize,
      color: sys.onSurfaceVariant,
    });
  });

  it('offers "Report message" by long press and by accessibility action when it can be reported (05 M42)', async () => {
    const onReport = jest.fn();
    await renderWithI18n(
      <ChatBubble
        text="Perfect, see you tomorrow!"
        author="Karim Haddad"
        time="18:31"
        mine={false}
        onReport={onReport}
      />,
    );
    const bubble = screen.getByRole('text', { name: THEIRS });
    expect(bubble.props.accessibilityActions).toEqual([
      { name: 'report', label: 'Report message' },
    ]);
    expect(bubble).toHaveStyle({ minHeight: tokens.size.touchMin });
    await fireEvent(bubble, 'longPress');
    await fireEvent(bubble, 'accessibilityAction', { nativeEvent: { actionName: 'report' } });
    expect(onReport).toHaveBeenCalledTimes(2);
    await fireEvent(bubble, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(onReport).toHaveBeenCalledTimes(2);
  });

  it('offers no report action otherwise', async () => {
    await renderWithI18n(
      <ChatBubble
        text="Perfect, see you tomorrow!"
        author="Karim Haddad"
        time="18:31"
        mine={false}
      />,
    );
    expect(screen.getByRole('text', { name: THEIRS }).props.accessibilityActions).toBeUndefined();
  });

  it('a bubble with nothing to report is not a control', async () => {
    await renderWithI18n(
      <ChatBubble text="On my way" author="You" time="07:31" mine state="sent" />,
    );
    const bubble = screen.getByRole('text', { name: 'You, 07:31: On my way, Sent' });
    expect(bubble.props.focusable).not.toBe(true);
    expect(bubble.props.onClick).toBeUndefined();
  });

  it('a short reportable message is still a full touch target, and takes no keyboard focus', async () => {
    await renderWithI18n(
      <ChatBubble text="ok" author="Karim Haddad" time="18:31" mine={false} onReport={jest.fn()} />,
    );
    const bubble = screen.getByRole('text', { name: 'Karim Haddad, 18:31: ok' });
    expectTouchTarget(bubble);
    expect(bubble.props.focusable).toBe(false);
  });
});
