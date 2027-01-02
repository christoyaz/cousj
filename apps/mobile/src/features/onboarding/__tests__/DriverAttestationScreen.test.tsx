// M08 "Before you drive" (05 §5 M08, S0-79, S0-81): a page in the first-run page's pattern. Two tick
// boxes, two facts in grey with their icons, and Confirm, disabled until both are ticked. No attested
// state and no Withdraw (S0-81). A pure screen: Confirm is a prop.
import { tokens } from '@cousj/design-tokens';
import type { AppIconName } from '@cousj/design-tokens/icons';
import {
  fireEvent,
  isHiddenFromAccessibility,
  screen,
  within,
} from '@testing-library/react-native';
import { Platform } from 'react-native';
import type { TestInstance } from 'test-renderer';
import { renderWithI18n, visibleTexts } from '../../../test/render';
import { expectTouchTarget, touchTarget } from '../../../test/touch-target';
import { AppIcon } from '../../../ui';
import { DriverAttestationScreen } from '../screens/DriverAttestationScreen';

/** The glyph AppIcon draws for a semantic name: a screen's test may not import the icon set (07 §11.4). */
async function glyphOf(name: AppIconName): Promise<string> {
  const { unmount } = await renderWithI18n(<AppIcon name={name} testID="probe" />);
  const probe = screen.getByTestId('probe', { includeHiddenElements: true });
  // The icon font's Text holds the glyph first, then the children it was given (none).
  const glyph = String([(probe.props as { children: unknown }).children].flat()[0]);
  await unmount();
  expect(glyph).toMatch(/^\p{Co}$/u);
  return glyph;
}

const { sys } = tokens.color;
const TITLE = 'Before you drive';
const LINE = 'Confirm both to offer rides. You only do this once.';
const LICENCE = 'I hold a valid driving licence';
const INSURED = 'The car I drive is insured';
const NO_DOCUMENTS = "We don't collect documents. False statements can lead to suspension.";
const POSITION =
  'When you drive, your booked passengers see your position from Start trip until the trip ends.';
const CONFIRM = 'Confirm';

const box = (name: string) => screen.getByRole('checkbox', { name });
const confirm = () => screen.getByRole('button', { name: CONFIRM });
/** The row Paper draws inside the checkbox: the box that holds the label and the tick box. */
const rowOf = (control: TestInstance) => control.children[0] as TestInstance;
/** The words on screen, without the icon font's glyphs (private-use characters). */
const words = () => visibleTexts().filter((text) => !/^\p{Co}+$/u.test(text));

describe('DriverAttestationScreen: M08 (S0-79, S0-81)', () => {
  it('heads the page with the brand headline in navy and the small grey line', async () => {
    await renderWithI18n(<DriverAttestationScreen onConfirm={jest.fn()} />);
    expect(screen.getByRole('header', { name: TITLE })).toHaveStyle({
      ...tokens.font.brand.headline,
      color: sys.primary,
    });
    expect(screen.getByText(LINE)).toHaveStyle({
      fontSize: tokens.font.role.caption.ios.fontSize,
      color: sys.onSurfaceVariant,
    });
  });

  it('shows the two statements, the two facts in grey, then Confirm, and nothing else', async () => {
    await renderWithI18n(<DriverAttestationScreen onConfirm={jest.fn()} />);
    expect(words()).toEqual([TITLE, LINE, LICENCE, INSURED, NO_DOCUMENTS, POSITION, CONFIRM]);
    for (const fact of [NO_DOCUMENTS, POSITION]) {
      expect(screen.getByText(fact)).toHaveStyle({ color: sys.onSurfaceVariant });
    }
    // S0-81: no attested state and no Withdraw.
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('draws each fact with its own decorative icon: a struck document, then a ringed pin', async () => {
    const documents = await glyphOf('noDocuments');
    const position = await glyphOf('positionRing');
    expect(documents).not.toBe(position);
    await renderWithI18n(<DriverAttestationScreen onConfirm={jest.fn()} />);
    for (const [id, glyph] of [
      ['driver-fact-documents-icon', documents],
      ['driver-fact-position-icon', position],
    ] as const) {
      const icon = screen.getByTestId(id, { includeHiddenElements: true });
      expect(icon).toHaveStyle({ fontSize: tokens.size.iconSm, color: sys.onSurfaceVariant });
      expect(icon).toHaveTextContent(glyph);
      expect(isHiddenFromAccessibility(icon)).toBe(true);
    }
  });

  it('has two tick boxes, unticked, in 36 dp rows that keep a 48 dp target', async () => {
    await renderWithI18n(<DriverAttestationScreen onConfirm={jest.fn()} />);
    for (const name of [LICENCE, INSURED]) {
      expect(box(name)).not.toBeChecked();
      expectTouchTarget(box(name));
      expect(touchTarget(box(name)).height).toBe(tokens.size.touchMin);
      expect(rowOf(box(name))).toHaveStyle({ minHeight: 36, paddingVertical: 0 });
    }
  });

  it('scrolls its content at a large text size, with Confirm kept under it', async () => {
    await renderWithI18n(<DriverAttestationScreen onConfirm={jest.fn()} />);
    const content = screen.getByTestId('driver-attestation-content');
    expect(content.type).toBe('RCTScrollView');
    expect(within(content).getByRole('checkbox', { name: LICENCE })).toBeOnTheScreen();
    expect(within(content).queryByRole('button', { name: CONFIRM })).toBeNull();
  });

  it('keeps Confirm disabled until both boxes are ticked, then calls onConfirm once', async () => {
    const onConfirm = jest.fn();
    await renderWithI18n(<DriverAttestationScreen onConfirm={onConfirm} />);
    expect(confirm()).toBeDisabled();
    await fireEvent.press(box(INSURED));
    expect(confirm()).toBeDisabled();
    await fireEvent.press(confirm());
    expect(onConfirm).not.toHaveBeenCalled();
    await fireEvent.press(box(LICENCE));
    expect(confirm()).toBeEnabled();
    expectTouchTarget(confirm());
    // The M08 board: a 48 dp button at full width, 24 dp from each side.
    expect(touchTarget(confirm()).height).toBe(tokens.size.buttonMd);
    expect(screen.getByTestId('driver-confirm-wrap')).toHaveStyle({
      alignSelf: 'stretch',
      paddingHorizontal: tokens.space['6'],
    });
    await fireEvent.press(confirm());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('while submitting, Confirm is busy and disabled and the boxes are locked', async () => {
    const onConfirm = jest.fn();
    await renderWithI18n(<DriverAttestationScreen onConfirm={onConfirm} submitting />);
    expect(confirm()).toBeBusy();
    expect(confirm()).toBeDisabled();
    expect(box(LICENCE)).toBeDisabled();
    expect(box(INSURED)).toBeDisabled();
    await fireEvent.press(confirm());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('shows no hard-coded text under the pseudo-locale (05 §13.2)', async () => {
    await renderWithI18n(<DriverAttestationScreen onConfirm={jest.fn()} />, { pseudo: true });
    expect(words()).toHaveLength(7);
    for (const text of words()) expect(text).toMatch(/^\[[^A-Za-z]*\]$/);
  });
});

describe('the back row (the M08 board)', () => {
  it("is as tall as the Android small bar, so the headline isn't crowded", async () => {
    await renderWithI18n(<DriverAttestationScreen onBack={jest.fn()} onConfirm={jest.fn()} />);
    expect(screen.getByTestId('driver-back-row')).toHaveStyle({
      minHeight: Platform.OS === 'ios' ? tokens.size.touchMin : 64,
    });
  });
});
