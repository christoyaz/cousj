// CountBadge (07 §5.7, §11.3, S0-62): Paper's Badge with the number in the chip role, "9+" at most; red
// (error with onError numbers, 16 dp on Android and 18 pt on iOS) or the navy tint of a card.
import { tokens } from '@cousj/design-tokens';
import { isHiddenFromAccessibility, screen } from '@testing-library/react-native';
import { Dimensions, Platform, StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { renderWithI18n } from '../test/render';
import { CountBadge } from './CountBadge';

const { sys } = tokens.color;
const NAME = '3 new requests';

describe('CountBadge (07 §5.7)', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    [1, '1'],
    [3, '3'],
    [9, '9'],
    [10, '9+'],
    [12, '9+'],
  ])('shows %d as %p', async (count, shown) => {
    await renderWithI18n(<CountBadge count={count} accessibilityLabel={NAME} />);
    expect(screen.getByText(shown)).toBeOnTheScreen();
  });

  it('shows nothing at 0', async () => {
    await renderWithI18n(<CountBadge count={0} accessibilityLabel={NAME} testID="badge" />);
    expect(screen.queryByTestId('badge', { includeHiddenElements: true })).toBeNull();
  });

  it('is read by its name when it has one', async () => {
    await renderWithI18n(<CountBadge count={3} accessibilityLabel={NAME} />);
    expect(screen.getByLabelText(NAME)).toHaveTextContent('3');
  });

  it('without a name it is hidden: the tab or the bell reads the count', async () => {
    await renderWithI18n(<CountBadge count={3} testID="badge" />);
    expect(
      isHiddenFromAccessibility(screen.getByTestId('badge', { includeHiddenElements: true })),
    ).toBe(true);
  });

  it('red: error with onError numbers in the chip role, 18 pt on iOS', async () => {
    await renderWithI18n(<CountBadge count={3} accessibilityLabel={NAME} />);
    expect(screen.getByText('3')).toHaveStyle({
      backgroundColor: sys.error,
      color: sys.onError,
      minHeight: 18,
      fontSize: tokens.font.role.chip.ios.fontSize,
      fontWeight: tokens.font.role.chip.ios.fontWeight,
    });
  });

  it('red on Android: 16 dp, the chip role of Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<CountBadge count={3} accessibilityLabel={NAME} />);
    expect(screen.getByText('3')).toHaveStyle({
      minHeight: 16,
      fontSize: tokens.font.role.chip.android.fontSize,
      fontFamily: 'sans-serif-medium',
      fontWeight: 'normal',
    });
  });

  // Pass 2 (Thu 12 Nov 2026): was "keeps Paper's line height, which centres the number, not the chip
  // role's"; Paper's line height (size / fontScale) clips the number above 100 % text, so the chip role's
  // line height is centred by padding instead. Pass 2 round 2: on both platforms, and the card too.
  it.each(['ios', 'android'] as const)(
    "centres the number on %s: the chip role's line height, padded to the badge's size",
    async (os) => {
      jest.replaceProperty(Platform, 'OS', os);
      await renderWithI18n(
        <>
          <CountBadge count={3} accessibilityLabel={NAME} />
          <CountBadge count={4} variant="card" />
        </>,
      );
      const line = tokens.font.role.chip[os].lineHeight;
      const red = StyleSheet.flatten(screen.getByText('3').props.style as StyleProp<TextStyle>);
      expect(red.lineHeight).toBe(line);
      expect(red.paddingVertical).toBe((tokens.size.countBadge[os] - line) / 2);
      const card = StyleSheet.flatten(
        screen.getByText('4 requests').props.style as StyleProp<TextStyle>,
      );
      expect(card.lineHeight).toBe(line);
      expect(card.paddingVertical).toBe((tokens.size.badgeHeight - line) / 2);
    },
  );

  it.each(['ios', 'android'] as const)(
    "on %s the chip role's line height fits in every badge size (the padding is never clamped)",
    (os) => {
      const line = tokens.font.role.chip[os].lineHeight;
      expect(line).toBeLessThanOrEqual(tokens.size.countBadge[os]);
      expect(line).toBeLessThanOrEqual(tokens.size.badgeHeight);
    },
  );

  it.each(['ios', 'android'] as const)(
    'red on %s: its min-height is the size.countBadge token (tokens v1.12, B05b decision 4)',
    async (os) => {
      jest.replaceProperty(Platform, 'OS', os);
      expect(tokens.size.countBadge).toEqual({ android: 16, ios: 18 });
      await renderWithI18n(<CountBadge count={3} accessibilityLabel={NAME} />);
      expect(screen.getByText('3')).toHaveStyle({ minHeight: tokens.size.countBadge[os] });
    },
  );

  // Pass 2 round 2 (Thu 12 Nov 2026): this test passed a name ("3 new requests") to the card; a card is
  // read by its words (07 §5.7; WCAG 2.5.3), so it takes none and its name is its visible words.
  it('on a card: the count with its words in the navy tint, read by those words (07 §5.5, §5.7)', async () => {
    await renderWithI18n(<CountBadge count={3} variant="card" testID="badge" />);
    expect(screen.getByText('3 requests')).toHaveStyle({
      backgroundColor: sys.primaryContainer,
      color: sys.onPrimaryContainer,
    });
    expect(screen.getByTestId('badge').props.accessibilityLabel).toBe('3 requests');
  });

  it('on a card a name cannot replace its words (07 §5.7; WCAG 2.5.3)', async () => {
    await renderWithI18n(
      // @ts-expect-error a card badge takes no accessibilityLabel: it is read by its words
      <CountBadge count={3} variant="card" accessibilityLabel={NAME} testID="badge" />,
    );
    expect(screen.getByTestId('badge').props.accessibilityLabel).toBe('3 requests');
    expect(screen.queryByLabelText(NAME)).toBeNull();
  });

  it('on a card: the chip role, at the badges’ height (size.badgeHeight)', async () => {
    await renderWithI18n(<CountBadge count={3} variant="card" />);
    expect(screen.getByText('3 requests')).toHaveStyle({
      minHeight: tokens.size.badgeHeight,
      fontSize: tokens.font.role.chip.ios.fontSize,
      fontWeight: tokens.font.role.chip.ios.fontWeight,
    });
  });

  it.each([
    [1, '1 request'],
    [9, '9 requests'],
    [12, '12 requests'],
  ])('on a card shows %d as %p: plural words, no "9+"', async (count, shown) => {
    await renderWithI18n(<CountBadge count={count} variant="card" />);
    expect(screen.getByText(shown)).toBeOnTheScreen();
    expect(screen.queryByText('9+')).toBeNull();
  });

  it('on a card without a name it is read by its words, not hidden', async () => {
    await renderWithI18n(<CountBadge count={3} variant="card" testID="badge" />);
    const badge = screen.getByTestId('badge');
    expect(isHiddenFromAccessibility(badge)).toBe(false);
    expect(screen.getByLabelText('3 requests')).toBeOnTheScreen();
  });

  it('on a card shows nothing at 0', async () => {
    await renderWithI18n(<CountBadge count={0} variant="card" testID="badge" />);
    expect(screen.queryByTestId('badge', { includeHiddenElements: true })).toBeNull();
  });

  describe('at 200 % text (07 §3.3: scaling on; §5.7: min-height that grows with the text)', () => {
    // Pass 2 round 2: a spy on `import * as ReactNative`'s useWindowDimensions never reached the
    // components (that namespace is a copy of the module), and Jest's own window has fontScale 2, so the
    // block passed at any scale. useWindowDimensions reads Dimensions.get('window'), the one shared object.
    const atScale = (fontScale: number) => {
      const window = { width: 320, height: 640, scale: 2, fontScale };
      jest.spyOn(Dimensions, 'get').mockReturnValue(window);
    };
    const flat = (text: string) =>
      StyleSheet.flatten(screen.getByText(text).props.style as StyleProp<TextStyle>);

    it.each(['ios', 'android'] as const)(
      'red on %s: no fixed height, a min-height of size.countBadge, the chip role line height',
      async (os) => {
        jest.replaceProperty(Platform, 'OS', os);
        atScale(2);
        await renderWithI18n(<CountBadge count={3} accessibilityLabel={NAME} />);
        const style = flat('3');
        expect(style.height).toBeUndefined();
        expect(style.minHeight).toBe(tokens.size.countBadge[os]);
        expect(style.lineHeight).toBe(tokens.font.role.chip[os].lineHeight);
        expect(screen.getByText('3').props.numberOfLines).not.toBe(1);
      },
    );

    it.each(['ios', 'android'] as const)(
      'on a card on %s: no fixed height, a min-height of size.badgeHeight, the chip role line height',
      async (os) => {
        jest.replaceProperty(Platform, 'OS', os);
        atScale(2);
        await renderWithI18n(<CountBadge count={3} variant="card" />);
        const style = flat('3 requests');
        expect(style.height).toBeUndefined();
        expect(style.minHeight).toBe(tokens.size.badgeHeight);
        expect(style.lineHeight).toBe(tokens.font.role.chip[os].lineHeight);
        expect(screen.getByText('3 requests').props.numberOfLines).not.toBe(1);
      },
    );

    // Pass 2 round 2: the width floor grows with the scaled line, so a one-digit badge stays a circle.
    // Amended Tue 1 Dec 2026 (B05b large text, the device at Android 200 %): on Android the red badge's line
    // grows to 1.5 × at most (kept by the student, Wed 9 Dec 2026), so its floor follows the capped line; on iOS
    // and on a card the line is not capped (07 §3.3 scopes its 1.5 × cap to Android).
    it.each(['ios', 'android'] as const)(
      'on %s the width floor grows with the text: a one-digit badge stays a circle',
      async (os) => {
        jest.replaceProperty(Platform, 'OS', os);
        atScale(2);
        await renderWithI18n(
          <>
            <CountBadge count={3} accessibilityLabel={NAME} />
            <CountBadge count={4} variant="card" />
          </>,
        );
        const line = tokens.font.role.chip[os].lineHeight;
        const redSize = tokens.size.countBadge[os];
        const cardSize = tokens.size.badgeHeight;
        const redScale = os === 'android' ? 1.5 : 2;
        expect(flat('3').minWidth).toBe(Math.max(redSize, line * redScale + (redSize - line)));
        expect(flat('4 requests').minWidth).toBe(Math.max(cardSize, line * 2 + (cardSize - line)));
      },
    );

    it.each(['ios', 'android'] as const)(
      'on %s at 100 % the width floor is the size',
      async (os) => {
        jest.replaceProperty(Platform, 'OS', os);
        atScale(1);
        await renderWithI18n(<CountBadge count={3} accessibilityLabel={NAME} />);
        expect(flat('3').minWidth).toBe(tokens.size.countBadge[os]);
      },
    );

    // B05b large text (Tue 1 Dec 2026): on the device at Android 200 % "9+" wrapped into a tall pill over the
    // Requests icon and label. On Android the red badge's number grows to 1.5 × at most, as the Android tab
    // labels do (07 §3.3). Kept by the student's answer of Wed 9 Dec 2026 (decisions log). The
    // evidence is Android only and 07 scopes the cap to Android, so iOS keeps no cap.
    it('red on Android: the number grows to 1.5 × at most, so "9+" stays a small pill', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      atScale(2);
      await renderWithI18n(
        <>
          <CountBadge count={12} accessibilityLabel={NAME} />
          <CountBadge count={3} accessibilityLabel={NAME} />
        </>,
      );
      expect(screen.getByText('9+').props.maxFontSizeMultiplier).toBe(1.5);
      expect(screen.getByText('3').props.maxFontSizeMultiplier).toBe(1.5);
    });

    it('red on iOS: no cap, the number grows with Dynamic Type (07 §3.3 caps Android only)', async () => {
      jest.replaceProperty(Platform, 'OS', 'ios');
      atScale(2);
      await renderWithI18n(
        <>
          <CountBadge count={12} accessibilityLabel={NAME} />
          <CountBadge count={3} accessibilityLabel={NAME} />
        </>,
      );
      expect(screen.getByText('9+').props.maxFontSizeMultiplier).toBeUndefined();
      expect(screen.getByText('3').props.maxFontSizeMultiplier).toBeUndefined();
    });

    it('on a card the words grow with the text, with no cap (07 §5.7)', async () => {
      atScale(2);
      await renderWithI18n(<CountBadge count={3} variant="card" />);
      expect(screen.getByText('3 requests').props.maxFontSizeMultiplier).toBeUndefined();
    });

    it('on iOS both variants grow with Dynamic Type: the chip role’s ramp', async () => {
      await renderWithI18n(
        <>
          <CountBadge count={3} accessibilityLabel={NAME} />
          <CountBadge count={4} variant="card" />
        </>,
      );
      const ramp = tokens.font.role.chip.ios.dynamicTypeRamp;
      expect(screen.getByText('3').props.dynamicTypeRamp).toBe(ramp);
      expect(screen.getByText('4 requests').props.dynamicTypeRamp).toBe(ramp);
    });
  });

  it('takes a lower text cap where it sits on an icon (issue 1418, requests-chat-21)', async () => {
    await renderWithI18n(<CountBadge count={2} testID="badge" maxScale={1.2} />);
    expect(
      screen.getByTestId('badge', { includeHiddenElements: true }).props.maxFontSizeMultiplier,
    ).toBe(1.2);
  });
});
