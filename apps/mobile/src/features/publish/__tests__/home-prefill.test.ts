// A point the app filled in by itself (the home point, 02 S0-124b, or the last used one) is not the member's choice:
// a swap of direction drops it, so home never becomes the far end of a ride from campus. Fictitious places.
import { findFormReducer, initialFindForm } from '../../find/form';
import { initialPublishForm, publishFormReducer, returnTripForm } from '../form';

const MORNING = new Date('2026-12-07T06:00:00Z');
const home = { label: 'Zouk Mosbeh', lat: 33.95, lng: 35.62 };
const chosen = { label: 'Kaslik', lat: 33.98, lng: 35.62 };

describe.each([
  ['Offer a ride', () => initialPublishForm(MORNING, null), publishFormReducer],
  ['Where to?', () => initialFindForm(MORNING), findFormReducer],
] as const)('%s: a filled-in point and the swap', (_, initial, reducer) => {
  const run = (...actions: { type: string; [key: string]: unknown }[]) =>
    actions.reduce(
      (form, action) => reducer(form as never, action as never) as never,
      initial() as never,
    ) as { place: unknown };
  const swap = { type: 'direction', direction: 'from_campus' };

  it('drops a filled-in point', () => {
    expect(run({ type: 'prefill', place: home }, swap).place).toBeNull();
  });

  it('keeps a point the member chose, over a filled-in one too', () => {
    expect(run({ type: 'place', place: chosen }, swap).place).toEqual(chosen);
    expect(
      run({ type: 'prefill', place: home }, { type: 'place', place: chosen }, swap).place,
    ).toEqual(chosen);
  });

  it('fills again after the swap back', () => {
    const back = { type: 'direction', direction: 'to_campus' };
    expect(
      run({ type: 'prefill', place: chosen }, swap, back, { type: 'prefill', place: home }).place,
    ).toEqual(home);
  });
});

describe('returnTripForm', () => {
  it('keeps the point of the trip just offered', () => {
    const offered = publishFormReducer(initialPublishForm(MORNING, null), {
      type: 'prefill',
      place: home,
    });
    const back = returnTripForm(offered);
    expect(publishFormReducer(back, { type: 'direction', direction: 'to_campus' }).place).toEqual(
      home,
    );
  });
});
