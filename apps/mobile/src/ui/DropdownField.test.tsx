// DropdownField (05 M44 and M06b, S0-141): one outlined field that opens a list sheet of radios.
import { fireEvent, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { renderWithI18n } from '../test/render';
import { expectTouchTarget } from '../test/touch-target';
import { DropdownField, type DropdownFieldProps } from './DropdownField';

const PROPS: DropdownFieldProps = {
  label: 'Faculty',
  placeholder: 'Choose your faculty',
  options: [
    { value: 'FTEST', label: 'Faculty of Testing' },
    { value: 'SFIX', label: 'School of Fixtures' },
  ],
  selected: null,
  onSelect: jest.fn(),
  testID: 'pick',
};
const open = () => fireEvent.press(screen.getByTestId('pick-field'));

describe('DropdownField', () => {
  it('is one button named by its label and what it holds', async () => {
    await renderWithI18n(<DropdownField {...PROPS} />);
    expect(screen.getByRole('button', { name: 'Faculty, Choose your faculty' })).toBeOnTheScreen();
    expect(screen.queryByRole('radio')).toBeNull();
    expectTouchTarget(screen.getByTestId('pick-field'));
  });

  it('is named by what is chosen', async () => {
    await renderWithI18n(<DropdownField {...PROPS} selected="SFIX" />);
    expect(screen.getByRole('button', { name: 'Faculty, School of Fixtures' })).toBeOnTheScreen();
  });

  // At large text the label grows: the room above the field grows with it, so it never covers the value.
  it.each([
    [1, 8],
    [2, 16],
  ])('at text scale %d keeps %d dp above for the label', async (fontScale, room) => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 360, height: 640, scale: 2, fontScale });
    await renderWithI18n(<DropdownField {...PROPS} />);
    expect(screen.getByTestId('pick-box')).toHaveStyle({ paddingTop: room });
    expect(screen.getByTestId('pick-field')).toHaveStyle({ paddingTop: room });
    jest.restoreAllMocks();
  });

  it('says that it opens a list', async () => {
    await renderWithI18n(<DropdownField {...PROPS} />);
    expect(screen.getByTestId('pick-field')).toHaveProp('accessibilityHint', 'Opens the list');
  });

  it('opens the list, takes a choice and closes', async () => {
    const onSelect = jest.fn();
    await renderWithI18n(<DropdownField {...PROPS} selected="SFIX" onSelect={onSelect} />);
    await open();
    expect(
      screen.getByRole('radio', { name: 'School of Fixtures', checked: true }),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Faculty of Testing' }));
    expect(onSelect).toHaveBeenLastCalledWith('FTEST');
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('closes on Close, and on the checked one, without a change', async () => {
    const onSelect = jest.fn();
    await renderWithI18n(<DropdownField {...PROPS} selected="SFIX" onSelect={onSelect} />);
    await open();
    await fireEvent.press(screen.getByRole('radio', { name: 'School of Fixtures' }));
    expect(screen.queryByRole('radio')).toBeNull();
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  // A long list scrolls: Close stands with the title, above the options, so it shows as the sheet opens.
  it('keeps Close above the options', async () => {
    await renderWithI18n(<DropdownField {...PROPS} />);
    await open();
    const order = screen
      .getAllByRole(/^(button|radio)$/u)
      .map((control) => control.props.accessibilityLabel as string);
    expect(order.indexOf('Close')).toBeLessThan(order.indexOf('Faculty of Testing'));
    expectTouchTarget(screen.getByRole('button', { name: 'Close' }));
  });

  it('does not open while disabled', async () => {
    await renderWithI18n(<DropdownField {...PROPS} disabled />);
    await open();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByRole('button', { name: /Faculty/u })).toBeDisabled();
  });
});
