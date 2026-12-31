// ToggleChip (05 §4.6; 07 §5.7): a chip that is on or off, with checkbox semantics: read as a checkbox,
// checked or not. Its label wraps and is never cut; its target is 48 dp.
import { Platform } from 'react-native';
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { renderWithI18n } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { ToggleChip } from './ToggleChip';

const LABEL = 'Tomorrow';
const { sys } = tokens.color;

function Chip({ initial = false, label = LABEL }: { initial?: boolean; label?: string }) {
  const [checked, setChecked] = useState(initial);
  return <ToggleChip label={label} checked={checked} onChange={setChecked} />;
}

const chip = (name = LABEL) => screen.getByRole('checkbox', { name });
const check = () => screen.queryByTestId('toggle-chip-check', { includeHiddenElements: true });

describe('ToggleChip (05 §4.6)', () => {
  it('is a checkbox named by its label, not checked, outlined, 48 dp', async () => {
    await renderWithI18n(<Chip />);
    expect(chip()).not.toBeChecked();
    expectTouchTarget(chip());
    expect(check()).toBeNull();
    expect(screen.getByTestId('toggle-chip')).toHaveStyle({
      borderWidth: 1,
      borderColor: sys.outline,
      borderRadius: tokens.radius.full,
    });
    expect(screen.getByText(LABEL)).toHaveStyle({ color: sys.onSurfaceVariant });
  });

  it('toggles on a press: checked, the check shown, in the selected tint', async () => {
    await renderWithI18n(<Chip />);
    await fireEvent.press(chip());
    expect(chip()).toBeChecked();
    expect(check()).toBeTruthy();
    expect(screen.getByTestId('toggle-chip')).toHaveStyle({
      backgroundColor: sys.secondaryContainer,
      borderColor: sys.secondaryContainer,
    });
    expect(screen.getByText(LABEL)).toHaveStyle({ color: sys.onSecondaryContainer });
    await fireEvent.press(chip());
    expect(chip()).not.toBeChecked();
  });

  it('starts checked when asked', async () => {
    await renderWithI18n(<Chip initial />);
    expect(chip()).toBeChecked();
  });

  it('is disabled when asked, and ignores a press', async () => {
    const onChange = jest.fn();
    await renderWithI18n(<ToggleChip label={LABEL} checked={false} onChange={onChange} disabled />);
    expect(chip()).toBeDisabled();
    await fireEvent.press(chip());
    expect(onChange).not.toHaveBeenCalled();
  });

  // The retro review of #81 (B01b, Mon 16 Nov 2026): a checked chip that is disabled kept the selected
  // tint and the active check while its label greyed, so it looked half active. 07 §3.8: disabled content
  // 38 %, disabled container 12 %.
  it('greys a checked chip that is disabled: the check and the label at 38 %, the fill at 12 %', async () => {
    await renderWithI18n(<ToggleChip label={LABEL} checked disabled onChange={jest.fn()} />);
    expect(chip()).toBeChecked();
    expect(screen.getByTestId('toggle-chip')).toHaveStyle({
      backgroundColor: sys.surfaceDisabled,
      borderColor: sys.surfaceDisabled,
    });
    expect(screen.getByText(LABEL)).toHaveStyle({ color: sys.onSurfaceDisabled });
    const box = check();
    if (box === null) throw new Error('no check drawn');
    const glyph = within(box).getByText(/./u, { includeHiddenElements: true });
    expect(glyph).toHaveStyle({ color: sys.onSurfaceDisabled });
  });

  it('wraps a long label and never cuts it', async () => {
    const long = 'Every weekday except the days the campus is closed';
    await renderWithI18n(<Chip label={long} />);
    expect(screen.getByText(long).props.numberOfLines).toBeUndefined();
    expect(chip(long)).toBeOnTheScreen();
  });

  it('draws its label in the chip role', async () => {
    await renderWithI18n(<Chip />);
    expect(screen.getByText(LABEL)).toHaveStyle({ fontSize: tokens.font.role.chip.ios.fontSize });
  });
});

// One choice of a group (B28's DateChips, B36's M12 filter): read as a radio, and the chosen one says
// "selected" as well as checked (the a11y annotations of M12: each chip a radio with `selected`).
const ALL = 'All';
const DRIVING = 'Driving';

describe('ToggleChip as a radio', () => {
  it('is a radio, selected and checked when chosen, neither when not', async () => {
    await renderWithI18n(
      <>
        <ToggleChip kind="radio" label={ALL} checked onChange={jest.fn()} />
        <ToggleChip kind="radio" label={DRIVING} checked={false} onChange={jest.fn()} />
      </>,
    );
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByRole('radio', { name: 'All' })).toBeSelected();
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Driving' })).not.toBeSelected();
    expect(screen.getByRole('radio', { name: 'Driving' })).not.toBeChecked();
  });

  it('a checkbox chip says nothing of "selected"', async () => {
    await renderWithI18n(<Chip initial />);
    expect(chip()).not.toBeSelected();
  });

  it('writes its label 14/20 medium in the text colour (issue 1418, publish-pin-15)', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithI18n(<ToggleChip label={LABEL} checked={false} onChange={jest.fn()} />);
    expect(screen.getByText(LABEL)).toHaveStyle({
      fontSize: 14,
      lineHeight: 20,
      color: tokens.color.sys.onSurface,
    });
    jest.restoreAllMocks();
  });
});
