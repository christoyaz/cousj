// M47, Car form (05 M47; review-log X1-1, X1-5, X1-6): a model from the list or one of the eight categories, never
// free text for consumption; the year, the colour by name, the plate, the default switch and Save; Remove on an
// existing car asks first. A pure screen. Fictitious values only.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { tokens } from '@cousj/design-tokens';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { CarFormScreen, type CarFormScreenProps } from '../screens/CarFormScreen';

const YEAR_REFUSED = 'This model was not sold in that year.';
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

  // One scroll view holds up to 20 results and then the shorter form: kept, its scroll position would open
  // the form past the model just picked.
  it('gives the chosen model a scroll view of its own, so it opens at the top', async () => {
    const scrollOf = (element: ReturnType<typeof screen.getByLabelText>) => {
      let node = element.parent;
      while (node !== null && node.type !== 'RCTScrollView') node = node.parent;
      if (node === null) throw new Error('not in a scroll view');
      return node;
    };
    await renderWithI18n(<CarFormScreen {...props({ results: [MODEL] })} />);
    const list = scrollOf(screen.getByLabelText('Year'));
    await press(/Zephyrine Moulin 1\.2 AT/u);
    // A boolean: a failing toBe on two instances is too large for Jest to print.
    expect(scrollOf(screen.getByLabelText('Year')) === list).toBe(false);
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
      expect(screen.getByText('One letter and up to 6 digits, like X 123456.')).toBeOnTheScreen();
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

const CAR = {
  id: '5b000000-0000-4000-8000-000000000001',
  vehicleModelId: 7,
  make: 'Zephyrine',
  model: 'Moulin',
  variant: null,
  category: 'compact' as const,
  modelYear: 2020,
  colour: 'grey' as const,
  plate: 'X123',
  isDefault: false,
};

describe('CarFormScreen: while a save or a removal is under way', () => {
  it('takes no edit and no second action', async () => {
    await renderWithI18n(
      <CarFormScreen {...props({ car: CAR, onDelete: jest.fn(), saving: true })} />,
    );
    expect(screen.getByRole('button', { name: 'Remove this car' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Change the model' })).toBeDisabled();
    expect(screen.getByLabelText('Year')).toHaveProp('editable', false);
    expect(screen.getByLabelText('Plate')).toHaveProp('editable', false);
    expect(screen.getByRole('radio', { name: 'Blue' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: /default/iu })).toBeDisabled();
  });
});

describe('CarFormScreen: accessibility', () => {
  it('shows the plate with its space, as the app writes it', async () => {
    await renderWithI18n(<CarFormScreen {...props({ car: CAR })} />);
    expect(screen.getByLabelText('Plate')).toHaveProp('value', 'X 123');
  });

  it('leaves 16 dp between wrapped rows of chips, so each keeps its 48 dp of touch', async () => {
    await renderWithI18n(<CarFormScreen {...props()} />);
    const group = screen.getByTestId('car-form.colours');
    expect(StyleSheet.flatten(group.props.style)).toMatchObject({
      rowGap: tokens.space['4'],
      columnGap: tokens.space['2'],
    });
  });

  it('says a refusal to the iOS screen reader', async () => {
    const before = Platform.OS;
    Platform.OS = 'ios';
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    await renderWithI18n(<CarFormScreen {...props({ error: 'A refusal.' })} />);
    expect(announce).toHaveBeenCalledWith('A refusal.', expect.anything());
    Platform.OS = before;
    announce.mockRestore();
  });
});

describe('CarFormScreen: the remove sheet', () => {
  it('hides the form from the screen reader while it asks, and Cancel removes nothing', async () => {
    const p = props({ car: CAR, onDelete: jest.fn() });
    await renderWithI18n(<CarFormScreen {...p} />);
    await press('Remove this car');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    await press('Cancel');
    expect(p.onDelete).not.toHaveBeenCalled();
    expect(save()).toBeOnTheScreen();
  });

  it('offers no removal for a new car', async () => {
    await renderWithI18n(<CarFormScreen {...props()} />);
    expect(screen.queryByRole('button', { name: 'Remove this car' })).toBeNull();
  });
});

describe('CarFormScreen: what an edit changes', () => {
  it('lets the model be changed, tells the caller, and saves a new default', async () => {
    const p = props({ car: CAR, onEdit: jest.fn() });
    await renderWithI18n(<CarFormScreen {...p} />);
    await press('Change the model');
    expect(screen.getByLabelText('Make or model')).toBeOnTheScreen();
    expect(p.onEdit).toHaveBeenCalled();
    await press("My model isn't listed");
    await press('Compact', 'radio');
    await press(/default/iu, 'switch');
    await press('Save');
    expect(p.onSave).toHaveBeenCalledWith(expect.objectContaining({ isDefault: true }));
  });

  it('says the server refused the year', async () => {
    await renderWithI18n(<CarFormScreen {...props({ car: CAR, yearRefused: true })} />);
    expect(screen.getByText(YEAR_REFUSED)).toBeOnTheScreen();
  });

  it.each(['1999', '2031'])('keeps Save off for the year %s', async (year) => {
    await renderWithI18n(<CarFormScreen {...props({ car: CAR })} />);
    await type('Year', year);
    expect(save()).toBeDisabled();
  });

  it('offers all eight categories and all twelve colours', async () => {
    await renderWithI18n(<CarFormScreen {...props()} />);
    await press("My model isn't listed");
    expect(screen.getAllByRole('radio')).toHaveLength(8 + 12);
  });
});

describe('CarFormScreen: a search with nothing to show', () => {
  it('says nothing about models while it is still searching', async () => {
    await renderWithI18n(<CarFormScreen {...props({ searching: true })} />);
    await type('Make or model', 'zed');
    expect(screen.queryByText('No model found.')).toBeNull();
  });

  it('says that there is no model, politely', async () => {
    await renderWithI18n(<CarFormScreen {...props()} />);
    await type('Make or model', 'zed');
    let node = screen.getByText('No model found.').parent;
    while (node !== null && node.props['accessibilityLiveRegion'] === undefined) node = node.parent;
    expect(node).toHaveProp('accessibilityLiveRegion', 'polite');
  });
});

describe('CarFormScreen: what stays quiet', () => {
  it('tells the caller when the year is changed, so an old refusal can go', async () => {
    const p = props({ car: CAR, onEdit: jest.fn() });
    await renderWithI18n(<CarFormScreen {...p} />);
    await type('Year', '2021');
    expect(p.onEdit).toHaveBeenCalled();
  });

  it('says nothing about a missing model above results', async () => {
    await renderWithI18n(<CarFormScreen {...props({ results: [MODEL] })} />);
    await type('Make or model', 'mou');
    expect(screen.queryByText('No model found.')).toBeNull();
  });

  it('says nothing about a missing model before two letters', async () => {
    await renderWithI18n(<CarFormScreen {...props()} />);
    expect(screen.queryByText('No model found.')).toBeNull();
    await type('Make or model', 'm');
    expect(screen.queryByText('No model found.')).toBeNull();
  });
});

describe('CarFormScreen: colour swatches (review-log X1-4)', () => {
  it('draws each colour’s token beside its name, outlined', async () => {
    await renderWithI18n(<CarFormScreen {...props()} />);
    const all = Object.entries(tokens.color.ext.vehicle);
    expect(all).toHaveLength(12);
    for (const [colour, value] of all) {
      // Outlined, so a white or a neutral dot shows on the chip.
      expect(screen.getByTestId(`swatch-${colour}`)).toHaveStyle({
        backgroundColor: value,
        borderWidth: 1,
        opacity: 1,
      });
    }
    expect(screen.getAllByTestId(/^swatch-/u)).toHaveLength(12);
  });

  it('fades the dots while a save runs, with their chips', async () => {
    await renderWithI18n(<CarFormScreen {...props({ car: CAR, saving: true })} />);
    expect(screen.getByTestId('swatch-red')).not.toHaveStyle({ opacity: 1 });
  });
});
