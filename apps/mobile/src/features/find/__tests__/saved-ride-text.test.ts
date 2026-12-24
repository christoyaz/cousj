// M69's two lines (05 M69, the board): the direction, campus and time, then the place and the days.
import type { SavedSearch } from '@cousj/api-client';
import en from '@cousj/i18n/en.json';
import type { TFunction } from 'i18next';
import { createI18n } from '../../../lib/i18n';
import { savedRideDays, savedRideLines } from '../saved-ride-text';

const ride: SavedSearch = {
  id: 'a9100000-0000-4000-8000-000000000001',
  campusId: 'a1100000-0000-4000-8000-000000000001',
  direction: 'to_campus',
  pin: { lat: 33.9, lng: 35.5 },
  pointLabel: 'Gemmayzeh',
  weekdays: 1,
  windowStart: '07:25',
  windowEnd: '07:55',
};
let t: TFunction;
beforeAll(async () => {
  t = (await createI18n(en)).t;
});

describe('savedRideDays', () => {
  it.each([
    [1, 'Mondays'],
    [64, 'Sundays'],
    [15, 'Mon to Thu'],
    [31, 'Mon to Fri'],
    [127, 'Every day'],
    [1 + 4 + 16, 'Mon · Wed · Fri'],
    [3, 'Mon · Tue'],
  ])('says %i as %s', (bits, text) => {
    expect(savedRideDays(bits, t)).toBe(text);
  });
});

describe('savedRideLines', () => {
  it('says a to-campus ride by its latest time, from the place', () => {
    expect(savedRideLines(ride, 'CST Mar Roukoz', t)).toEqual({
      title: 'To CST Mar Roukoz, by 07:55',
      spoken: 'To CST Mar Roukoz, by 07:55',
      detail: 'From Gemmayzeh · Mondays',
    });
  });

  it('says a from-campus ride with its window, to the place', () => {
    expect(
      savedRideLines(
        {
          ...ride,
          direction: 'from_campus',
          windowStart: '17:00',
          windowEnd: '18:30',
          weekdays: 15,
          pointLabel: 'Jal el Dib',
        },
        'CSM Medical Sciences',
        t,
      ),
    ).toEqual({
      title: 'From CSM Medical Sciences, 17:00\u2009\u2060\u2013\u2009\u206018:30',
      spoken: 'From CSM Medical Sciences, between 17:00 and 18:30',
      detail: 'To Jal el Dib · Mon to Thu',
    });
  });
});
