// SwitchRow (05 M16 "Every week", S0-101; 07 §5.7): a row with a label and a switch, read as a switch (on or
// off) named by its label, with its supporting line under it; its target is 48 dp and a disabled row does
// not answer a press.
import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { renderWithI18n } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { SwitchRow } from './SwitchRow';

const LABEL = 'Every week';
const LINE = 'Every Monday · holidays are skipped';

function Row({ initial = false, disabled = false }: { initial?: boolean; disabled?: boolean }) {
  const [checked, setChecked] = useState(initial);
  return (
    <SwitchRow
      label={LABEL}
      checked={checked}
      onChange={setChecked}
      disabled={disabled}
      supporting={checked ? LINE : undefined}
    />
  );
}
const row = () => screen.getByRole('switch', { name: LABEL });

describe('SwitchRow', () => {
  it('is a switch named by its label, off, with a 48 dp target', async () => {
    await renderWithI18n(<Row />);
    expect(row()).not.toBeChecked();
    expectTouchTarget(row());
  });

  it('turns on with a press and shows its supporting line only then', async () => {
    await renderWithI18n(<Row />);
    expect(screen.queryByText(LINE)).toBeNull();
    await fireEvent.press(row());
    expect(row()).toBeChecked();
    expect(screen.getByText(LINE)).toBeOnTheScreen();
    await fireEvent.press(row());
    expect(row()).not.toBeChecked();
  });

  it('gives the screen reader the supporting line with the name (07 §9.2)', async () => {
    await renderWithI18n(<Row initial />);
    expect(row().props.accessibilityHint).toBe(LINE);
  });

  it('does not answer a press when disabled', async () => {
    await renderWithI18n(<Row disabled />);
    await fireEvent.press(row());
    expect(row()).not.toBeChecked();
  });
});
