// M46, My cars (05 M46; S0-129): one row per car ("<make model> <year>", "<colour> · <plate>", "Default"), "Add a
// car" up to three, the empty line (DR-3) and the loading and error forms. A pure screen. Fictitious cars only.
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { MyCarsScreen, type MyCarsScreenProps } from '../screens/MyCarsScreen';

const car = (id: string, rest: Partial<Parameters<typeof carRow>[0]> = {}) =>
  carRow({ id, ...rest });
function carRow(row: {
  id: string;
  make?: string;
  model?: string;
  plate?: string;
  isDefault?: boolean;
}) {
  return {
    make: 'Zephyrine',
    model: 'Moulin',
    plate: 'X123456',
    isDefault: false,
    vehicleModelId: 1,
    variant: null,
    category: 'family_sedan' as const,
    modelYear: 2020,
    colour: 'grey' as const,
    ...row,
  };
}
function props(state: MyCarsScreenProps['state']): MyCarsScreenProps {
  return { state, onAdd: jest.fn(), onOpen: jest.fn(), onRetry: jest.fn(), onHelp: jest.fn() };
}

describe('MyCarsScreen (M46)', () => {
  it('lists each car with its year, colour, plate and the default mark, and opens it', async () => {
    const p = props({ status: 'ready', cars: [car('a', { isDefault: true })] });
    await renderWithI18n(<MyCarsScreen {...p} />);
    const row = screen.getByRole('button', {
      name: /Zephyrine Moulin 2020.*Grey · X 123456.*Default/u,
    });
    expectTouchTarget(row);
    await fireEvent.press(row);
    expect(p.onOpen).toHaveBeenCalledWith('a');
  });

  it('leaves out the make of a car picked by category', async () => {
    await renderWithI18n(
      <MyCarsScreen
        {...props({ status: 'ready', cars: [car('a', { make: 'Other', model: 'Family sedan' })] })}
      />,
    );
    expect(screen.getByText('Family sedan 2020')).toBeOnTheScreen();
  });

  it('says there is no car yet and offers Add a car', async () => {
    const p = props({ status: 'ready', cars: [] });
    await renderWithI18n(<MyCarsScreen {...p} />);
    expect(screen.getByText('No car yet.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add a car' }));
    expect(p.onAdd).toHaveBeenCalledTimes(1);
  });

  it('has no Add a car at three cars', async () => {
    await renderWithI18n(
      <MyCarsScreen {...props({ status: 'ready', cars: [car('a'), car('b'), car('c')] })} />,
    );
    expect(screen.queryByRole('button', { name: 'Add a car' })).toBeNull();
    expect(screen.getByText('You can have up to 3. Remove one to add another.')).toBeOnTheScreen();
  });

  it('offers Try again when the cars could not be read', async () => {
    const p = props({ status: 'error' });
    await renderWithI18n(<MyCarsScreen {...p} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });
});
