// The small top bar of a page with a back control (07 §5.12; the boards of M22, M43, M58 and M66): 64 dp on
// Android under the status bar, the back arrow 4 dp from the edge and the title at 56 dp. The iPhone's bar keeps
// the back control's 48 dp.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import { renderWithI18n } from '../test/render';
import { SmallTopBar } from './SmallTopBar';

const TITLE = 'Privacy centre';
const BACK = 'Back';
const style = () =>
  StyleSheet.flatten<ViewStyle>(screen.getByTestId('bar').props.style as ViewStyle);
const android = Platform.OS;
afterEach(() => jest.replaceProperty(Platform, 'OS', android));

describe('SmallTopBar', () => {
  it('is 64 dp on Android, the title 56 dp from the edge', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(
      <SmallTopBar testID="bar" title={TITLE} backLabel={BACK} onBack={jest.fn()} />,
    );
    expect(style().minHeight).toBe(64);
    // 4 dp of padding, the 48 dp control, then 4 dp.
    expect(style().paddingStart).toBe(tokens.space['1']);
    expect(style().gap).toBe(tokens.space['1']);
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
  });

  it("keeps the iPhone's height", async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(
      <SmallTopBar testID="bar" title={TITLE} backLabel={BACK} onBack={jest.fn()} />,
    );
    expect(style().minHeight).toBe(tokens.size.touchMin);
  });

  it("ends a card page's bar 4 dp from the edge, and a find or publish bar at the gutter", async () => {
    await renderWithI18n(
      <SmallTopBar testID="bar" title={TITLE} backLabel={BACK} onBack={jest.fn()} />,
    );
    expect(style().paddingEnd).toBe(tokens.space['1']);
    await screen.unmount();
    await renderWithI18n(
      <SmallTopBar testID="bar" centredOnIos title={TITLE} backLabel={BACK} onBack={jest.fn()} />,
    );
    expect(style().paddingEnd).toBe(tokens.layout.gutter);
  });

  it('goes back by the named control, and names the title a header when asked', async () => {
    const onBack = jest.fn();
    await renderWithI18n(
      <SmallTopBar titleIsHeader title={TITLE} backLabel={BACK} onBack={onBack} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: BACK }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('header', { name: TITLE })).toBeOnTheScreen();
  });
});
