// 04 §8.2's rounding: km a whole number; CO₂ in kg with one decimal, tonnes above 1,000 kg; money whole US$.
import { co2Amount, kmAmount, litresAmount, usdAmount } from '../format';

it.each([
  [0, '0'],
  [499, '0'],
  [41_500, '42'],
  [12_430_000, '12,430'],
])('%i m is %s km', (metres, expected) => {
  expect(kmAmount(metres)).toBe(expected);
});

it.each([
  [0, { value: '0.0', unit: 'kg' }],
  [7_349, { value: '7.3', unit: 'kg' }],
  [1_000_000, { value: '1,000.0', unit: 'kg' }],
  [1_900_000, { value: '1.9', unit: 't' }],
])('%i g of CO₂', (grams, expected) => {
  expect(co2Amount(grams)).toEqual(expected);
});

it('litres have one decimal, money is whole dollars', () => {
  expect(litresAmount(3_149)).toBe('3.1');
  expect(usdAmount(148_049)).toBe('1,480');
});
