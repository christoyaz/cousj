// The weekly scope as one segmented control (issue 1418, day-safety-19): two radios in one bordered group.
import { fireEvent, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { EditScope } from '../screens/EditScope';

const onScope = jest.fn();
const draw = () =>
  renderWithI18n(
    <EditScope
      date="Mon 12 Oct"
      weekdays="Monday"
      scope="occurrence"
      onScope={onScope}
      disabled={false}
      withCar={false}
    />,
  );

describe('EditScope, one segmented control', () => {
  it('draws one outlined group that wraps, its halves 48 dp tall with no hitSlop to overlap', async () => {
    await draw();
    const group = screen.getByTestId('trip.edit.scopes');
    expect(StyleSheet.flatten(group.props.style as object)).toMatchObject({
      flexDirection: 'row',
      flexWrap: 'wrap',
      borderWidth: 1,
    });
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(2);
    for (const radio of radios) {
      expectTouchTarget(radio);
      expect(radio.props['hitSlop']).toBeUndefined();
      expect(StyleSheet.flatten(radio.props.style as object)).toMatchObject({ flexGrow: 1 });
    }
  });

  it('keeps the two names, the chosen one checked, and takes a press', async () => {
    await draw();
    expect(screen.getByRole('radio', { name: 'Only Mon 12 Oct' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Every Monday' }));
    expect(onScope).toHaveBeenCalledWith('series');
  });
});
