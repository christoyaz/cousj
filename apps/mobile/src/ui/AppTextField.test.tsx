// AppTextField (07 §5.2, S0-68 "E1 Outlined"; 05 §4.6): Paper's outlined TextInput, a 1 dp outline at
// radius 16, 2 dp primary while focused, the label always visible, the helper under it, an error that
// replaces the helper and is linked to the field, and a counter under the end edge. Found by its label.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { renderWithI18n, visibleTexts } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { AppTextField, type AppTextFieldProps } from './AppTextField';

const LABEL = 'Car model';
const HELPER = 'As written on the registration';
const ERROR = 'Write the model in 40 characters or fewer';
const { sys } = tokens.color;

function Field(props: Partial<AppTextFieldProps>) {
  const [value, setValue] = useState(props.value ?? '');
  return <AppTextField label={LABEL} {...props} value={value} onChangeText={setValue} />;
}

const input = () => screen.getByLabelText(LABEL);
const outline = () => screen.getByTestId('text-input-outline', { includeHiddenElements: true });

describe('AppTextField (07 §5.2)', () => {
  it('is found by its label, shown even while empty', async () => {
    await renderWithI18n(<Field />);
    expect(input()).toBeOnTheScreen();
    expect(visibleTexts()).toContain(LABEL);
  });

  it('is outlined: 1 dp of outline at radius 16, then 2 dp of primary while focused', async () => {
    await renderWithI18n(<Field />);
    expect(outline()).toHaveStyle({
      borderWidth: 1,
      borderColor: sys.outline,
      borderRadius: tokens.radius.md,
    });
    await fireEvent(input(), 'focus');
    expect(outline()).toHaveStyle({ borderWidth: 2, borderColor: sys.primary });
    await fireEvent(input(), 'blur');
    expect(outline()).toHaveStyle({ borderWidth: 1, borderColor: sys.outline });
  });

  it('asks for the number keyboard when told to, and for the default one otherwise', async () => {
    await renderWithI18n(<Field keyboardType="number-pad" />);
    expect(input()).toHaveProp('keyboardType', 'number-pad');
  });

  it('is at least 48 dp high', async () => {
    await renderWithI18n(<Field />);
    expectTouchTarget(input());
  });

  it('reads the helper as the hint and shows it under the field', async () => {
    await renderWithI18n(<Field helper={HELPER} />);
    expect(screen.getByHintText(HELPER)).toBe(input());
    expect(screen.getByText(HELPER)).toBeOnTheScreen();
  });

  it('ends a wrong field that has a mark with the filled error circle (publish-pin-25)', async () => {
    await renderWithI18n(
      <AppTextField
        label={ERROR}
        value="25:00"
        onChangeText={jest.fn()}
        endIcon="time"
        error={ERROR}
      />,
    );
    const glyphs = MaterialCommunityIcons.glyphMap as Record<string, number>;
    expect(
      screen.getByTestId('app-text-field-end-icon', { includeHiddenElements: true }),
    ).toHaveTextContent(String.fromCodePoint(Number(glyphs['alert-circle'])));
  });

  it('shows an error in place of the helper, with the error icon, linked as the hint', async () => {
    await renderWithI18n(<Field helper={HELPER} error={ERROR} />);
    expect(screen.queryByText(HELPER)).toBeNull();
    expect(screen.getByText(ERROR)).toHaveStyle({ color: sys.error });
    expect(screen.getByText(ERROR)).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(input()).toHaveProp('accessibilityHint', ERROR);
    expect(
      screen.getByTestId('app-text-field-error-icon', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(outline()).toHaveStyle({ borderWidth: 2, borderColor: sys.error });
  });

  describe('an error that appears (05 §4.1.3: a live region on Android, an announcement on iOS)', () => {
    /** A field whose error appears once the text is longer than 3 characters. */
    function Checked() {
      const [value, setValue] = useState('');
      return (
        <AppTextField
          label={LABEL}
          value={value}
          onChangeText={setValue}
          error={value.length > 3 ? ERROR : undefined}
        />
      );
    }
    let announce: jest.SpyInstance;
    beforeEach(() => {
      // React Native's Jest preset already mocks it: clear the calls of the test before.
      announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
      announce.mockClear();
    });
    afterEach(() => jest.restoreAllMocks());

    it('is announced politely on iOS when it appears, once', async () => {
      jest.replaceProperty(Platform, 'OS', 'ios');
      await renderWithI18n(<Checked />);
      await fireEvent.changeText(input(), 'Kia');
      expect(announce.mock.calls).toEqual([]);
      await fireEvent.changeText(input(), 'Picanto');
      await fireEvent.changeText(input(), 'Picanto 2019');
      expect(screen.getByText(ERROR)).toBeOnTheScreen();
      expect(announce.mock.calls).toEqual([[ERROR, { queue: true }]]);
    });

    it('is left to the live region on Android, not announced twice', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      await renderWithI18n(<Checked />);
      await fireEvent.changeText(input(), 'Picanto');
      expect(screen.getByText(ERROR)).toHaveProp('accessibilityLiveRegion', 'polite');
      expect(announce.mock.calls).toEqual([]);
    });

    // The retro review of #81 (B01b, Mon 16 Nov 2026): `error=""` turned the field red with no message,
    // hid the helper and announced an empty string on iOS.
    it('treats an empty error as none: the helper stays, nothing red, nothing announced', async () => {
      jest.replaceProperty(Platform, 'OS', 'ios');
      await renderWithI18n(<Field helper={HELPER} error="" />);
      expect(screen.getByText(HELPER)).toBeOnTheScreen();
      expect(input()).toHaveProp('accessibilityHint', HELPER);
      expect(
        screen.queryByTestId('app-text-field-error-icon', { includeHiddenElements: true }),
      ).toBeNull();
      expect(outline()).toHaveStyle({ borderWidth: 1, borderColor: sys.outline });
      expect(announce.mock.calls).toEqual([]);
    });

    // Round 1 of the retro lane (B01b): an error of only white space is no error either.
    it.each([' ', '\n', ' \t '])(
      'treats an error of only white space (%j) as none, like an empty one',
      async (blank) => {
        jest.replaceProperty(Platform, 'OS', 'ios');
        await renderWithI18n(<Field helper={HELPER} error={blank} />);
        expect(screen.getByText(HELPER)).toBeOnTheScreen();
        expect(input()).toHaveProp('accessibilityHint', HELPER);
        expect(
          screen.queryByTestId('app-text-field-error-icon', { includeHiddenElements: true }),
        ).toBeNull();
        expect(outline()).toHaveStyle({ borderWidth: 1, borderColor: sys.outline });
        expect(announce.mock.calls).toEqual([]);
      },
    );
  });

  it('counts the characters under the end edge when it has a limit', async () => {
    await renderWithI18n(<Field maxLength={40} value="Kia Picanto" />);
    const counter = screen.getByText('11 / 40');
    expect(counter).toHaveStyle({ marginStart: 'auto' });
    expect(counter).toHaveProp('accessibilityLabel', '11 of 40 characters');
    await fireEvent.changeText(input(), 'Kia Picanto 2019');
    expect(screen.getByText('16 / 40')).toBeOnTheScreen();
  });

  it('refuses the characters past its limit', async () => {
    await renderWithI18n(<Field maxLength={5} />);
    await fireEvent.changeText(input(), 'Picanto');
    expect(input()).toHaveDisplayValue('Pican');
    expect(input()).toHaveProp('maxLength', 5);
  });

  it('shows no counter without a limit', async () => {
    await renderWithI18n(<Field value="Kia" />);
    expect(visibleTexts().filter((text) => text.includes(' / '))).toEqual([]);
  });

  it('is multiline when asked', async () => {
    await renderWithI18n(<Field multiline />);
    expect(input()).toHaveProp('multiline', true);
  });

  it('lets the OS text size grow its text without a cap (07 §3.3; 05 §4.6 asks at least 2)', async () => {
    await renderWithI18n(<Field helper={HELPER} />);
    expect(input()).toHaveProp('maxFontSizeMultiplier', 0);
    expect(screen.getByText(HELPER)).toHaveProp('maxFontSizeMultiplier', 0);
  });

  it('wraps a long helper rather than cutting it', async () => {
    const long = `${HELPER}, with the year if you know it, so the passengers find the car at the pickup`;
    await renderWithI18n(<Field helper={long} />);
    expect(screen.getByText(long).props.numberOfLines).toBeUndefined();
  });

  // Device run of B31 (Tue 1 Dec 2026): at 200 % text Paper's floating label, which is always one line
  // (InputLabel's numberOfLines 1), cut "Note to the driver (optional)" to "Note to the driver (option…".
  // A field label is never cut (05 §14, 1.4.4: layouts wrap): the field measures its label at the size and
  // width of Paper's and, when it takes more than one line, draws it above the field, where it wraps.
  describe('a label too long for one line (05 §14)', () => {
    const LONG = 'Note to the driver (optional)';
    const measure = () =>
      screen.getByTestId('app-text-field-label-measure', { includeHiddenElements: true });
    const paperLabel = () =>
      screen.queryByTestId('app-text-field-input-label-inactive', { includeHiddenElements: true });
    const lines = (count: number) => ({
      nativeEvent: { lines: Array.from({ length: count }, () => ({ text: LONG })) },
    });

    it('is measured at the field text size with no cap, unseen and unread', async () => {
      await renderWithI18n(<Field label={LONG} />);
      expect(measure()).toHaveTextContent(LONG);
      expect(measure()).toHaveProp('maxFontSizeMultiplier', 0);
      // The `body` role, the field's text size: 17 pt on iOS, 16 dp on Android.
      expect(measure()).toHaveStyle({ fontSize: Platform.OS === 'ios' ? 17 : 16 });
      expect(measure()).not.toBeVisible();
      expect(screen.getByLabelText(LONG)).toBeOnTheScreen();
    });

    it("keeps Paper's floating label while the label fits on one line", async () => {
      await renderWithI18n(<Field label={LONG} />);
      // Two lines first, so the test fails if a label that fits again never gets Paper's back.
      await fireEvent(measure(), 'textLayout', lines(2));
      expect(paperLabel()).toBeNull();
      await fireEvent(measure(), 'textLayout', lines(1));
      expect(paperLabel()).not.toBeNull();
      expect(
        screen.queryByTestId('app-text-field-label', { includeHiddenElements: true }),
      ).toBeNull();
    });

    it('draws it whole above the field, wrapping, once it takes two lines', async () => {
      await renderWithI18n(<Field label={LONG} helper={HELPER} />);
      await fireEvent(measure(), 'textLayout', lines(2));
      const above = screen.getByTestId('app-text-field-label', { includeHiddenElements: true });
      expect(above).toHaveTextContent(LONG);
      expect(above.props.numberOfLines).toBeUndefined();
      expect(above).toHaveProp('maxFontSizeMultiplier', 0);
      expect(above).toHaveStyle({ color: sys.onSurfaceVariant });
      expect(paperLabel()).toBeNull();
      // The field keeps its name and hint, so the label above is not read a second time.
      expect(screen.getByLabelText(LONG)).toHaveProp('accessibilityHint', HELPER);
      expect(screen.queryAllByText(LONG)).toEqual([]);
    });

    it('draws the label above in the error colour on an error', async () => {
      await renderWithI18n(<Field label={LONG} error={ERROR} />);
      await fireEvent(measure(), 'textLayout', lines(2));
      expect(
        screen.getByTestId('app-text-field-label', { includeHiddenElements: true }),
      ).toHaveStyle({ color: sys.error });
    });
  });

  it('draws its counter in the pseudo-locale', async () => {
    await renderWithI18n(<Field maxLength={40} value="Kia" />, { pseudo: true });
    expect(visibleTexts().some((text) => text.startsWith('[3 / 40'))).toBe(true);
  });

  it('limits without a counter when asked (issue 1418, day-safety-28)', async () => {
    await renderWithI18n(
      <AppTextField
        label={LABEL}
        value="2020"
        onChangeText={jest.fn()}
        maxLength={4}
        counter={false}
      />,
    );
    expect(screen.queryByText('4 / 4')).toBeNull();
    expect(input().props.maxLength).toBe(4);
  });
});
