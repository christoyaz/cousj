// DateChips (07 §5.2; 05 M16, S0-101): one day out of a row of chips, read as a radio group, each chip a
// radio with a 48 dp target; the chosen one checked.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { DateChips } from './DateChips';

const OPTIONS = [
  { value: '2026-10-12', label: 'Today' },
  { value: '2026-10-13', label: 'Tomorrow' },
  { value: '2026-10-14', label: 'Wed 14 Oct' },
];

describe('DateChips (07 §5.2)', () => {
  it('is one radio group with a radio per day, only the chosen one checked', async () => {
    await renderWithI18n(<DateChips options={OPTIONS} value="2026-10-13" onChange={jest.fn()} />);
    expect(screen.getByTestId('date-chips-group')).toHaveProp('accessibilityRole', 'radiogroup');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Tomorrow' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Today' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Wed 14 Oct' })).not.toBeChecked();
  });

  it('answers a tap with the day of the chip', async () => {
    const onChange = jest.fn();
    await renderWithI18n(<DateChips options={OPTIONS} value="2026-10-12" onChange={onChange} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Wed 14 Oct' }));
    expect(onChange).toHaveBeenCalledWith('2026-10-14');
  });

  it('keeps the chosen day when its own chip is tapped again', async () => {
    const onChange = jest.fn();
    await renderWithI18n(<DateChips options={OPTIONS} value="2026-10-12" onChange={onChange} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Today' }));
    expect(onChange).toHaveBeenCalledWith('2026-10-12');
  });

  it('gives each chip a 48 dp target', async () => {
    await renderWithI18n(<DateChips options={OPTIONS} value="2026-10-12" onChange={jest.fn()} />);
    for (const chip of screen.getAllByRole('radio')) expectTouchTarget(chip);
  });

  // A touch never reaches past its parent's bounds, and the row's ScrollView clips: the chips' slop above
  // and below needs room inside the scrolled content, (touchMin - the 32 dp chip) / 2 on each side.
  it('leaves room in the row for the chips’ slop, so their 48 dp target is not clipped', async () => {
    await renderWithI18n(<DateChips options={OPTIONS} value="2026-10-12" onChange={jest.fn()} />);
    expect(screen.getByTestId('date-chips').props.contentContainerStyle).toMatchObject({
      paddingVertical: (tokens.size.touchMin - tokens.space['7']) / 2,
    });
  });

  it('takes no height for its touch slop and runs to the screen edge (publish-pin-16, 17)', async () => {
    await renderWithI18n(
      <DateChips options={[{ value: 'a', label: 'Today' }]} value="a" onChange={jest.fn()} />,
    );
    const strip = screen.getByTestId('date-chips');
    expect(strip).toHaveStyle({ marginVertical: -8, marginEnd: -tokens.layout.gutter });
    expect(strip.props.contentContainerStyle).toMatchObject({
      paddingVertical: 8,
      paddingEnd: tokens.layout.gutter,
    });
  });
});
