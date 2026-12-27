import { initialPublishForm, publishFormReducer, returnTripForm } from '../form';
import { chosenShare, parseAmount, publishChoice } from '../price-choice';
import { seriesInput, tripInput } from '../publish-server';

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

describe('publishChoice', () => {
  const lowered = { mode: 'lowered', capMinor: 150 } as const;

  it.each([
    ['on', false, lowered, lowered],
    ['off', false, lowered, null],
    ['off', true, null, null],
    ['on', true, null, { mode: 'free' }],
    ['loading', true, null, null],
    ['error', false, lowered, lowered],
  ] as const)('with cost sharing %s and no car %s', (pricing, noCar, price, sent) => {
    expect(publishChoice(price, pricing, noCar)).toEqual(sent);
  });
});

describe('the choice in the draft', () => {
  const base = {
    ...initialPublishForm(new Date(), 'campus'),
    direction: 'from_campus' as const,
    place: { label: 'Zouk', lat: 33.9, lng: 35.6 },
    leaveAt: '17:00',
    vehicleId: 'car-1',
  };
  const lowered = { ...base, price: { mode: 'lowered', capMinor: 150 } as const };
  const free = { ...base, price: { mode: 'free' } as const };

  it('goes out with the publish, one-off and weekly', () => {
    expect(tripInput(lowered, 'q', 'k')?.priceChoice).toEqual(lowered.price);
    expect(seriesInput({ ...free, repeat: true }, 'q', 'k')?.priceChoice).toEqual(free.price);
    expect(tripInput(base, 'q', 'k')).not.toHaveProperty('priceChoice');
  });

  it('keeps the same draft when nothing changes', () => {
    expect(publishFormReducer(base, { type: 'price', price: null })).toBe(base);
    expect(publishFormReducer(lowered, { type: 'price', price: { ...lowered.price } })).toBe(
      lowered,
    );
  });

  it('drops an amount, never Free, with another car or place', () => {
    const car = { type: 'car', vehicleId: 'car-2' } as const;
    expect(publishFormReducer(lowered, car).price).toBeNull();
    expect(publishFormReducer(free, car).price).toEqual(free.price);
    const place = { type: 'place', place: { label: 'Byblos', lat: 34.1, lng: 35.65 } } as const;
    expect(publishFormReducer(lowered, place).price).toBeNull();
  });

  it('opens the choice again for a driver who had no car', () => {
    const none = { ...free, vehicleId: null };
    expect(publishFormReducer(none, { type: 'car', vehicleId: 'car-1' }).price).toBeNull();
  });

  it('starts the way back from the suggestion', () => {
    expect(returnTripForm(lowered).price).toBeNull();
  });
});
