// ErrorState (07 §5.11 "Transient → retry", S0-70 E1, S0-71; 05 §4.1 S-ERR): two forms. With nothing
// loaded, the EmptyState form: the alert tile, the caller's line, an outlined "Try again" with the refresh
// icon, and "Get help" as a text button at the bottom, always (B26: M67 exists). Over data
// loaded earlier, the acting error StatusStrip "Couldn't refresh." with "Try again" at its end. Queried by
// role and name; the 48 dp target checked on the styles.
import { tokens } from '@cousj/design-tokens';
import { icons, type AppIconName } from '@cousj/design-tokens/icons';
import { pseudoLocalize } from '@cousj/i18n';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { fireEvent, isHiddenFromAccessibility, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { renderWithI18n, visibleTexts } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { ErrorState } from './ErrorState';

const { ext, sys } = tokens.color;
const ID = 'error-state';
// 05 §4.1 S-ERR's drawn line (S3-States), the caller's own key.
const NOT_LOADED = "Something went wrong. Your trips didn't load.";
const FAILED = "Couldn't refresh.";
const RETRY = 'Try again';
const HELP = 'Get help';
const STRIP = `${FAILED}, ${RETRY}`;

/** The character MaterialCommunityIcons draws for a semantic name. */
const glyph = (name: AppIconName) =>
  String.fromCodePoint(
    (MaterialCommunityIcons.glyphMap as Record<string, number>)[icons[name].mdi ?? ''] ?? 0,
  );
const icon = (name: AppIconName) => screen.getByText(glyph(name), { includeHiddenElements: true });
/** The words on screen, without the icon font's glyphs (private-use characters). */
const words = () => visibleTexts().filter((text) => !/^\p{Co}+$/u.test(text));
/** The Surface that paints a button: the parent of its pressable. */
const fill = (name: string) => screen.getByRole('button', { name }).parent;
const names = () =>
  screen.getAllByRole('button').map((button) => button.props.accessibilityLabel as string);

describe('ErrorState with nothing loaded: the EmptyState form (S0-70, E1)', () => {
  it('holds the alert tile in navy, not read, and the caller’s line, centred', async () => {
    await renderWithI18n(<ErrorState text={NOT_LOADED} onRetry={jest.fn()} onHelp={jest.fn()} />);
    const tile = screen.getByTestId(`${ID}-form-tile`, { includeHiddenElements: true });
    expect(tile).toHaveStyle({
      width: tokens.size.iconTile,
      height: tokens.size.iconTile,
      backgroundColor: ext.iconTile,
    });
    expect(icons['status.error'].mdi).toBe('alert-circle-outline');
    expect(icon('status.error')).toHaveStyle({
      color: ext.onIconTile,
      fontSize: tokens.size.iconMd,
    });
    expect(isHiddenFromAccessibility(tile)).toBe(true);
    expect(screen.getByText(NOT_LOADED)).toHaveStyle({
      fontSize: tokens.font.role.body.ios.fontSize,
      color: sys.onSurface,
      textAlign: 'center',
      maxWidth: 280,
    });
    expect(screen.getByText(NOT_LOADED).props.numberOfLines).toBeUndefined();
    expect(screen.queryByRole('header')).toBeNull();
  });

  it('"Try again" is outlined, with the 18 dp refresh icon, at least 48 dp, and calls onRetry', async () => {
    const onRetry = jest.fn();
    const onHelp = jest.fn();
    await renderWithI18n(<ErrorState text={NOT_LOADED} onRetry={onRetry} onHelp={onHelp} />);
    const retry = screen.getByRole('button', { name: RETRY });
    expect(fill(RETRY)).toHaveStyle({
      backgroundColor: sys.surface,
      borderWidth: 1,
      borderColor: sys.outline,
    });
    expect(screen.getByText(RETRY)).toHaveStyle({ color: sys.primary });
    expect(icon('refresh')).toHaveStyle({ color: sys.primary, fontSize: tokens.size.iconSm });
    expect(isHiddenFromAccessibility(icon('refresh'))).toBe(true);
    expectTouchTarget(retry);
    expect(retry).toBeEnabled();
    expect(retry).not.toBeBusy();
    await fireEvent.press(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onHelp).not.toHaveBeenCalled();
  });

  it('"Get help" is a text button after "Try again", at least 48 dp, and calls onHelp', async () => {
    const onRetry = jest.fn();
    const onHelp = jest.fn();
    await renderWithI18n(<ErrorState text={NOT_LOADED} onRetry={onRetry} onHelp={onHelp} />);
    expect(names()).toEqual([RETRY, HELP]);
    expect(words()).toEqual([NOT_LOADED, RETRY, HELP]);
    const help = screen.getByRole('button', { name: HELP });
    expect(fill(HELP)).toHaveStyle({ backgroundColor: 'transparent', borderWidth: 0 });
    expect(screen.getByText(HELP)).toHaveStyle({ color: ext.link });
    expectTouchTarget(help);
    await fireEvent.press(help);
    expect(onHelp).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('keeps "Get help" at the bottom, the same place on every error (WCAG 3.2.6)', async () => {
    await renderWithI18n(<ErrorState text={NOT_LOADED} onRetry={jest.fn()} onHelp={jest.fn()} />);
    expect(screen.getByTestId(ID)).toHaveStyle({
      flexGrow: 1,
      justifyContent: 'space-between',
      gap: tokens.space['4'],
    });
    expect(screen.getByTestId(`${ID}-foot`)).toHaveStyle({ alignItems: 'center' });
  });

  // B26: M67 exists, so every S-ERR card with nothing loaded carries "Get help" (05 §4.1's note of Fri 27 Nov
  // 2026): a caller with no help to give no longer type-checks.
  it('needs onHelp with nothing loaded: "Get help" is always at the bottom (B26)', async () => {
    // @ts-expect-error -- onHelp is required in the form with nothing loaded
    const missing = <ErrorState text={NOT_LOADED} onRetry={jest.fn()} />;
    expect(missing).toBeDefined();
    await renderWithI18n(<ErrorState text={NOT_LOADED} onRetry={jest.fn()} onHelp={jest.fn()} />);
    expect(screen.getByRole('button', { name: HELP })).toBeOnTheScreen();
    expect(screen.getByTestId(`${ID}-foot`)).toBeOnTheScreen();
  });

  it('while retrying, "Try again" keeps its label, is busy and disabled, and ignores a press', async () => {
    const onRetry = jest.fn();
    await renderWithI18n(
      <ErrorState text={NOT_LOADED} onRetry={onRetry} onHelp={jest.fn()} retrying />,
    );
    const retry = screen.getByRole('button', { name: RETRY });
    expect(retry).toBeBusy();
    expect(retry).toBeDisabled();
    expect(screen.getByText(RETRY)).toBeOnTheScreen();
    expect(screen.queryByText(glyph('refresh'), { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(retry);
    expect(onRetry).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: HELP })).toBeEnabled();
  });

  it('gives each button its own test id, under the state’s (as the ActionBar does)', async () => {
    await renderWithI18n(<ErrorState text={NOT_LOADED} onRetry={jest.fn()} onHelp={jest.fn()} />);
    expect(screen.getAllByTestId(`${ID}-retry`)).toHaveLength(1);
    expect(screen.getAllByTestId(`${ID}-help`)).toHaveLength(1);
    expect(screen.getByTestId(`${ID}-retry`)).toBe(screen.getByRole('button', { name: RETRY }));
    expect(screen.getByTestId(`${ID}-help`)).toBe(screen.getByRole('button', { name: HELP }));
  });

  it('shows its two actions in the pseudo-locale in full', async () => {
    await renderWithI18n(<ErrorState text={NOT_LOADED} onRetry={jest.fn()} onHelp={jest.fn()} />, {
      pseudo: true,
    });
    for (const label of [pseudoLocalize(RETRY), pseudoLocalize(HELP)]) {
      expect(screen.getByRole('button', { name: label })).toBeOnTheScreen();
      expect(screen.getByText(label).props.numberOfLines).toBeUndefined();
    }
  });
});

describe('ErrorState over data loaded earlier: the acting error strip (S0-71)', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    // React Native's Jest preset already mocks it: clear the calls of the test before.
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('is one button, "Couldn’t refresh." with "Try again" at its end, at least 48 dp, and calls onRetry', async () => {
    const onRetry = jest.fn();
    await renderWithI18n(<ErrorState loaded onRetry={onRetry} />);
    const strip = screen.getByRole('button', { name: STRIP });
    expect(names()).toEqual([STRIP]);
    expect(words()).toEqual([FAILED, RETRY]);
    expectTouchTarget(strip);
    await fireEvent.press(strip);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('is the error strip: errorContainer, a 2 dp error line, the secondary size, 20 dp icons', async () => {
    await renderWithI18n(<ErrorState loaded onRetry={jest.fn()} />);
    expect(screen.getByTestId(ID)).toBe(screen.getByRole('button', { name: STRIP }));
    expect(screen.getByTestId(ID)).toHaveStyle({
      backgroundColor: sys.errorContainer,
      borderRadius: tokens.radius.sm,
      borderBottomWidth: 2,
      borderBottomColor: sys.error,
    });
    const { fontSize, lineHeight } = tokens.font.role.sectionTitle.ios;
    expect(screen.getByText(FAILED)).toHaveStyle({
      fontSize,
      lineHeight,
      color: sys.onErrorContainer,
    });
    expect(icon('status.error')).toHaveStyle({ fontSize: tokens.size.iconStripLarge });
    expect(icon('chevron.next')).toHaveStyle({ fontSize: tokens.size.iconStripLarge });
  });

  it('while retrying, a press does nothing: the running retry is not started again', async () => {
    const onRetry = jest.fn();
    await renderWithI18n(<ErrorState loaded retrying onRetry={onRetry} />);
    const strip = screen.getByRole('button', { name: STRIP });
    await fireEvent.press(strip);
    await fireEvent.press(strip);
    expect(onRetry).not.toHaveBeenCalled();
    // The strip has no busy look: it keeps its words and its size.
    expect(words()).toEqual([FAILED, RETRY]);
    expectTouchTarget(strip);
  });

  it('while retrying, the strip is busy and disabled, under the same name (07 §5.1)', async () => {
    await renderWithI18n(<ErrorState loaded retrying onRetry={jest.fn()} />);
    const strip = screen.getByRole('button', { name: STRIP });
    expect(strip).toBeBusy();
    expect(strip).toBeDisabled();
  });

  it('once the retry has ended, it is enabled, not busy, and a press calls onRetry again', async () => {
    const onRetry = jest.fn();
    await renderWithI18n(<ErrorState loaded retrying={false} onRetry={onRetry} />);
    const strip = screen.getByRole('button', { name: STRIP });
    expect(strip).toBeEnabled();
    expect(strip).not.toBeBusy();
    await fireEvent.press(strip);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('has no tile, no line of its own and no "Get help"', async () => {
    await renderWithI18n(<ErrorState loaded onRetry={jest.fn()} />);
    expect(screen.queryByTestId(`${ID}-form-tile`, { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText(NOT_LOADED)).toBeNull();
    expect(screen.queryByRole('button', { name: HELP })).toBeNull();
    expect(screen.queryByText(HELP)).toBeNull();
  });

  it('takes no "Get help" and no line: the strip is the one button', async () => {
    await renderWithI18n(
      // @ts-expect-error -- over earlier data the strip holds no Get help and no line (S0-71)
      <ErrorState loaded text={NOT_LOADED} onRetry={jest.fn()} onHelp={jest.fn()} />,
    );
    expect(names()).toEqual([STRIP]);
    expect(words()).toEqual([FAILED, RETRY]);
  });

  it('on iOS is said once, at once, by the strip itself: not announced twice', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithI18n(<ErrorState loaded onRetry={jest.fn()} />);
    expect(announce.mock.calls).toEqual([[STRIP, { queue: false }]]);
  });

  it('on Android is left to the strip’s assertive live region', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<ErrorState loaded onRetry={jest.fn()} />);
    expect(screen.getByTestId(ID)).toHaveProp('accessibilityLiveRegion', 'assertive');
    expect(announce.mock.calls).toEqual([]);
  });

  it('shows the strip’s words in the pseudo-locale in full', async () => {
    await renderWithI18n(<ErrorState loaded onRetry={jest.fn()} />, { pseudo: true });
    const failed = pseudoLocalize(FAILED);
    expect(screen.getByText(failed).props.numberOfLines).toBeUndefined();
    expect(
      screen.getByRole('button', { name: `${failed}, ${pseudoLocalize(RETRY)}` }),
    ).toBeOnTheScreen();
  });
});

describe('ErrorState with nothing loaded is said (WCAG 4.1.3)', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());
  const draw = () =>
    renderWithI18n(<ErrorState text={NOT_LOADED} onRetry={jest.fn()} onHelp={jest.fn()} />);

  it('on iOS announces the line at once', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await draw();
    expect(announce.mock.calls).toEqual([[NOT_LOADED, { queue: false }]]);
  });

  it('on Android the line is an assertive live region', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await draw();
    expect(screen.getByText(NOT_LOADED)).toHaveProp('accessibilityLiveRegion', 'assertive');
    expect(announce).not.toHaveBeenCalled();
  });
});
