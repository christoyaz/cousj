// SeatStepper (07 §5.2; 05 §4.6's Stepper): − value +, from 1 to 4 seats; one adjustable control for the
// screen reader, with increment and decrement and the value read as "2 seats".
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { renderWithI18n, visibleTexts } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { SeatStepper } from './SeatStepper';

const LABEL = 'Seats offered';

function Stepper({ initial, onChange }: { initial: number; onChange?: (seats: number) => void }) {
  const [seats, setSeats] = useState(initial);
  return (
    <SeatStepper
      label={LABEL}
      value={seats}
      onChange={(next) => {
        onChange?.(next);
        setSeats(next);
      }}
    />
  );
}

const stepper = () => screen.getByRole('adjustable', { name: LABEL });
const fewer = () => screen.getByRole('button', { name: 'One seat fewer' });
const more = () => screen.getByRole('button', { name: 'One seat more' });

describe('SeatStepper (07 §5.2)', () => {
  it('is adjustable, named, with its value from 1 to 4 read as seats', async () => {
    await renderWithI18n(<Stepper initial={2} />);
    expect(stepper()).toHaveAccessibilityValue({ min: 1, max: 4, now: 2, text: '2 seats' });
    expect(stepper()).toHaveProp('accessibilityActions', [
      { name: 'increment' },
      { name: 'decrement' },
    ]);
    expect(visibleTexts()).toContain('2');
  });

  it('reads one seat in the singular', async () => {
    await renderWithI18n(<Stepper initial={1} />);
    expect(stepper()).toHaveAccessibilityValue({ now: 1, text: '1 seat' });
  });

  it('steps up and down with the screen reader actions, within 1 to 4', async () => {
    const onChange = jest.fn();
    await renderWithI18n(<Stepper initial={3} onChange={onChange} />);
    await fireEvent(stepper(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(stepper()).toHaveAccessibilityValue({ now: 4 });
    await fireEvent(stepper(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(onChange.mock.calls).toEqual([[4]]);
    for (let step = 0; step < 4; step += 1) {
      await fireEvent(stepper(), 'accessibilityAction', {
        nativeEvent: { actionName: 'decrement' },
      });
    }
    expect(stepper()).toHaveAccessibilityValue({ now: 1 });
    expect(onChange.mock.calls).toEqual([[4], [3], [2], [1]]);
  });

  it('steps with − and +, 48 dp each, − disabled at 1 and + at 4', async () => {
    await renderWithI18n(<Stepper initial={1} />);
    expectTouchTarget(fewer());
    expectTouchTarget(more());
    expect(fewer()).toBeDisabled();
    expect(more()).toBeEnabled();
    for (const step of [2, 3, 4]) {
      await fireEvent.press(more());
      expect(stepper()).toHaveAccessibilityValue({ now: step });
    }
    expect(more()).toBeDisabled();
    expect(fewer()).toBeEnabled();
    await fireEvent.press(fewer());
    expect(stepper()).toHaveAccessibilityValue({ now: 3 });
  });

  it('reads its value and its buttons in the pseudo-locale', async () => {
    await renderWithI18n(<Stepper initial={2} />, { pseudo: true });
    expect((stepper().props.accessibilityValue as { text: string }).text).toMatch(
      /^\[2 šéáţš~+\]$/,
    );
    expect(screen.getByRole('button', { name: /^\[Óñé šéáţ ƒéŵéŕ~+\]$/ })).toBeOnTheScreen();
  });

  it('keeps a long label whole for the screen reader', async () => {
    const long = 'Seats you offer on this trip, not counting the driver';
    await renderWithI18n(<SeatStepper label={long} value={2} onChange={jest.fn()} />);
    expect(screen.getByRole('adjustable', { name: long })).toBeOnTheScreen();
  });
  it('stops at a floor above 1 when one is given: the seats already booked (05 M30; B36)', async () => {
    const onChange = jest.fn();
    await renderWithI18n(<SeatStepper label={LABEL} value={2} min={2} onChange={onChange} />);
    expect(stepper()).toHaveAccessibilityValue({ min: 2, max: 4, now: 2, text: '2 seats' });
    expect(fewer()).toBeDisabled();
    await fireEvent(stepper(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.press(more());
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('writes the number at 22 sp inside stronger button edges (issue 1418, day-safety-18)', async () => {
    await renderWithI18n(<SeatStepper label={LABEL} value={2} onChange={jest.fn()} />);
    expect(screen.getByText('2', { includeHiddenElements: true })).toHaveStyle({ fontSize: 22 });
    for (const edge of screen.getAllByTestId(/-container$/, { includeHiddenElements: true })) {
      expect(edge).toHaveStyle({ borderColor: tokens.color.sys.outline });
    }
  });
});
