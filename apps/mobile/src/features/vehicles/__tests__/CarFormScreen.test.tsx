// M47, Car form (05 M47; review-log X1-1, X1-5, X1-6): a model from the list or one of the eight categories, never
// free text for consumption; the year, the colour by name, the plate, the default switch and Save; Remove on an
// existing car asks first. A pure screen. Fictitious values only.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { CarFormScreen, type CarFormScreenProps } from '../screens/CarFormScreen';

const MODEL = {
  id: 7,
  make: 'Zephyrine',
  model: 'Moulin',
  variant: '1.2 AT',
  yearFrom: 2018,
  yearTo: 2022,
};
function props(rest: Partial<CarFormScreenProps> = {}): CarFormScreenProps {
  return {
    car: null,
    results: [],
    searching: false,
    saving: false,
    error: null,
    onSearch: jest.fn(),
    onSave: jest.fn(),
    ...rest,
  };
}
const type = async (label: string, text: string) =>
  act(() => fireEvent.changeText(screen.getByLabelText(label), text));
const press = async (name: string | RegExp, role: 'button' | 'radio' | 'switch' = 'button') =>
  fireEvent.press(screen.getByRole(role, { name }));
const save = () => screen.getByRole('button', { name: 'Save' });

describe('CarFormScreen (M47)', () => {
  it('searches as the member types, from two characters, with the year when it is one', async () => {
    const p = props();
    await renderWithI18n(<CarFormScreen {...p} />);
    await type('Make or model', 'm');
    expect(p.onSearch).toHaveBeenLastCalledWith('', null);
    await type('Make or model', 'mou');
    expect(p.onSearch).toHaveBeenLastCalledWith('mou', null);
    await type('Year', '2020');
    expect(p.onSearch).toHaveBeenLastCalledWith('mou', 2020);
  });

  it('saves a model of the list with its year, colour and plate', async () => {
    const p = props({ results: [MODEL] });
    await renderWithI18n(<CarFormScreen {...p} />);
    expect(save()).toBeDisabled();
    await type('Make or model', 'mou');
    await press(/Zephyrine Moulin 1\.2 AT/u);
    await type('Year', '2020');
    await press('Grey', 'radio');
    await type('Plate', 'x 123456');
    await press('Save');
    expect(p.onSave).toHaveBeenCalledWith({
      id: null,
      modelId: 7,
      fallbackCategory: null,
      modelYear: 2020,
      colour: 'grey',
      plate: 'X123456',
      isDefault: false,
    });
  });

  it('saves a category when the model is not listed', async () => {
    const p = props();
    await renderWithI18n(<CarFormScreen {...p} />);
    await press("My model isn't listed");
    await press('Family sedan', 'radio');
    await type('Year', '2019');
    await press('Blue', 'radio');
    await type('Plate', 'X12');
    await press('Save');
    expect(p.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: null, fallbackCategory: 'family_sedan', plate: 'X12' }),
    );
  });

  it.each(['123', 'XX1', 'X1234567', 'X'])(
    'keeps Save off for the plate %s and says why',
    async (plate) => {
      await renderWithI18n(<CarFormScreen {...props()} />);
      await press("My model isn't listed");
      await press('Compact', 'radio');
      await type('Year', '2019');
      await press('Blue', 'radio');
      await type('Plate', plate);
      expect(save()).toBeDisabled();
      expect(screen.getByText('One letter and up to 6 digits, like B 123456.')).toBeOnTheScreen();
    },
  );

  it('starts from the car being edited and keeps its model until another is picked', async () => {
    const p = props({
      car: {
        id: 'c1',
        vehicleModelId: 7,
        make: 'Zephyrine',
        model: 'Moulin',
        variant: null,
        category: 'compact',
        modelYear: 2021,
        colour: 'red',
        plate: 'X99',
        isDefault: true,
      },
      onDelete: jest.fn(),
    });
    await renderWithI18n(<CarFormScreen {...p} />);
    await press('Save');
    expect(p.onSave).toHaveBeenCalledWith({
      id: 'c1',
      modelId: 7,
      fallbackCategory: null,
      modelYear: 2021,
      colour: 'red',
      plate: 'X99',
      isDefault: true,
    });
    await press('Remove this car');
    expect(p.onDelete).not.toHaveBeenCalled();
    await press('Remove');
    expect(p.onDelete).toHaveBeenCalledTimes(1);
  });

  it('shows the refusal it is given', async () => {
    await renderWithI18n(<CarFormScreen {...props({ error: 'You can have up to 3.' })} />);
    expect(screen.getByText('You can have up to 3.')).toBeOnTheScreen();
  });
});

describe('CarFormScreen (M47): what the member is told', () => {
  it('says a search failed, never that there is no model, and searches again', async () => {
    const p = props({ searchFailed: true });
    await renderWithI18n(<CarFormScreen {...p} />);
    await type('Make or model', 'mou');
    expect(screen.queryByText('No model found.')).toBeNull();
    expect(screen.getByText("Couldn't search. Try again.")).toBeOnTheScreen();
    await press('Try again');
    expect(p.onSearch).toHaveBeenLastCalledWith('mou', null);
  });

  it('keeps Save off for a year the picked model was not sold in', async () => {
    const p = props({ results: [MODEL] });
    await renderWithI18n(<CarFormScreen {...p} />);
    await type('Make or model', 'mou');
    await press(/Zephyrine Moulin 1\.2 AT/u);
    await type('Year', '2010');
    await press('Grey', 'radio');
    await type('Plate', 'X1');
    expect(screen.getByText('This model was sold from 2018 to 2022.')).toBeOnTheScreen();
    expect(save()).toBeDisabled();
    await press('Change the model');
    expect(p.onSearch).toHaveBeenLastCalledWith('mou', 2010);
  });

  it('cannot turn the default car’s switch off, and says how to change it', async () => {
    await renderWithI18n(
      <CarFormScreen
        {...props({
          car: {
            id: 'c1',
            vehicleModelId: 7,
            make: 'Other',
            model: 'Compact car',
            variant: null,
            category: 'compact',
            modelYear: 2021,
            colour: 'red',
            plate: 'X99',
            isDefault: true,
          },
        })}
      />,
    );
    expect(screen.getByRole('switch', { name: /Default car/u })).toBeDisabled();
    expect(screen.getByText('To change it, make another car the default.')).toBeOnTheScreen();
    expect(screen.getByText('Compact')).toBeOnTheScreen();
  });
});

describe('CarFormScreen (M47): back from the categories', () => {
  it('searches again with the year as it is now', async () => {
    const p = props();
    await renderWithI18n(<CarFormScreen {...p} />);
    await type('Make or model', 'zed');
    await press("My model isn't listed");
    await type('Year', '2020');
    await press('Search the models');
    expect(p.onSearch).toHaveBeenLastCalledWith('zed', 2020);
  });
});
