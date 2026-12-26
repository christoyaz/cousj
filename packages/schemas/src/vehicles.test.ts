// The car answers (B57; 03 §4 Cars; review-log X1-1 to X1-7): list_my_vehicles and upsert_vehicle's owner row,
// delete_vehicle's id and search_vehicle_models' rows. A malformed answer is null and a row keeps only the keys
// the screens use. Fictitious values only.
import { describe, expect, it } from 'vitest';
import {
  parseMyVehicles,
  parseSavedVehicle,
  parseVehicleDeleted,
  parseVehicleModels,
} from '../index.ts';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const row = {
  id: ID,
  vehicle_model_id: 12,
  make: 'Zephyrine',
  model: 'Moulin',
  variant: null,
  category: 'family_sedan',
  powertrain: 'ice',
  model_year: 2020,
  colour: 'grey',
  plate: 'X123',
  seats_max: 4,
  is_default: true,
};
const car = {
  id: ID,
  vehicleModelId: 12,
  make: 'Zephyrine',
  model: 'Moulin',
  variant: null,
  category: 'family_sedan',
  modelYear: 2020,
  colour: 'grey',
  plate: 'X123',
  isDefault: true,
};

describe('the caller’s cars', () => {
  it('reads the owner’s rows and keeps only what the screens use', () => {
    expect(parseMyVehicles([row])).toEqual([car]);
    expect(parseMyVehicles([])).toEqual([]);
    expect(parseSavedVehicle(row)).toEqual(car);
  });

  it.each([
    ['an unknown colour', { ...row, colour: 'pink' }],
    ['an unknown category', { ...row, category: 'tank' }],
    ['a plate that is no plate', { ...row, plate: '123' }],
    ['a missing id', { ...row, id: undefined }],
  ])('refuses %s', (_name, bad) => {
    expect(parseMyVehicles([bad])).toBeNull();
    expect(parseSavedVehicle(bad)).toBeNull();
  });

  it('reads a deletion’s answer', () => {
    expect(parseVehicleDeleted({ id: ID })).toEqual({ id: ID });
    expect(parseVehicleDeleted({})).toBeNull();
  });
});

describe('the values the server can store', () => {
  it('reads every category, every colour and a six-digit plate', () => {
    const categories = [
      'small_city',
      'compact',
      'family_sedan',
      'compact_suv',
      'pickup',
      'large_suv',
      'hybrid',
      'electric',
    ];
    const colours = [
      'white',
      'black',
      'silver',
      'grey',
      'blue',
      'red',
      'green',
      'yellow',
      'orange',
      'brown',
      'beige',
      'other',
    ];
    for (const category of categories) {
      expect(parseSavedVehicle({ ...row, category })).toMatchObject({ category });
    }
    for (const colour of colours) {
      expect(parseSavedVehicle({ ...row, colour })).toMatchObject({ colour });
    }
    expect(parseSavedVehicle({ ...row, plate: 'X123456' })).toMatchObject({ plate: 'X123456' });
  });
});

describe('the model search', () => {
  const found = {
    id: 12,
    make: 'Zephyrine',
    model: 'Moulin',
    variant: '1.2 AT',
    model_year_from: 2018,
    model_year_to: 2022,
    powertrain: 'ice',
    category: 'family_sedan',
    consumption_source: 'epa',
    l_per_100km: 5.5,
    kwh_per_100km: null,
    co2_g_per_km: 128,
  };

  it('reads the rows', () => {
    expect(parseVehicleModels([found])).toEqual([
      {
        id: 12,
        make: 'Zephyrine',
        model: 'Moulin',
        variant: '1.2 AT',
        yearFrom: 2018,
        yearTo: 2022,
      },
    ]);
    expect(parseVehicleModels([])).toEqual([]);
  });

  it('refuses a row with its years the wrong way round or no make', () => {
    expect(parseVehicleModels([{ ...found, model_year_to: 2017 }])).toBeNull();
    expect(parseVehicleModels([{ ...found, make: '' }])).toBeNull();
    expect(parseVehicleModels({})).toBeNull();
  });
});
