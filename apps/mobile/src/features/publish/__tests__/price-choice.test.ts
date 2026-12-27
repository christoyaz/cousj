import { chosenShare, parseAmount } from '../price-choice';

describe('parseAmount', () => {
  it.each([
    ['1.00', 100],
    ['1,5', 150],
    [' 1.65 ', 165],
    ['0.95', null],
    ['1.70', null],
    ['1.52', null],
    ['1.555', null],
    ['', null],
    ['free', null],
  ])('reads %p against US$1.65', (text, minor) => {
    expect(parseAmount(text, 165)).toBe(minor);
  });
});

describe('chosenShare', () => {
  const share = { state: 'priced', perSeatMinor: 165, perSeatLbp: 147000 } as const;

  it('shows the suggestion, a lower amount or free', () => {
    expect(chosenShare(share, null)).toBe(share);
    expect(chosenShare(share, { mode: 'lowered', capMinor: 150 }).perSeatMinor).toBe(150);
    expect(chosenShare(share, { mode: 'lowered', capMinor: 200 })).toBe(share);
    expect(chosenShare(share, { mode: 'free' })).toEqual({
      state: 'free',
      perSeatMinor: 0,
      perSeatLbp: 0,
    });
  });
});
