// B32's driver pin search (03 §4.4; 05 M28 Reads): search_passenger_requests(trip_id), as
// 20261221160000_b32_pin_search_invited.sql builds it. Fictitious personas only.
import { describe, expect, it } from 'vitest';
import { parsePassengerPins } from './passenger-pins.ts';

const PIN = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const PIN_2 = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';

/** One row as the function builds it: the area is point_area's circle, never the pin. */
const row = (over: Record<string, unknown> = {}) => ({
  passenger_request_id: PIN,
  passenger: { first_name: 'Maya', last_name: 'Khoury', verified: true },
  area: { centre: { lat: 33.9, lng: 35.5 }, radius_m: 500, locality: 'Jal el Dib' },
  time_kind: 'arrive_by',
  needed_at: '2026-12-21T05:45:00+00:00',
  note: 'I wait by the pharmacy.',
  est_detour_s: 240,
  time_delta_s: -300,
  invited: false,
  ...over,
});

describe('parsePassengerPins', () => {
  it('reads a row into the keys M28 uses, with the invited flag', () => {
    expect(
      parsePassengerPins([row(), row({ passenger_request_id: PIN_2, invited: true })]),
    ).toEqual([
      {
        id: PIN,
        passenger: { firstName: 'Maya', lastName: 'Khoury', verified: true },
        area: { centre: { lat: 33.9, lng: 35.5 }, radiusM: 500, locality: 'Jal el Dib' },
        timeKind: 'arrive_by',
        neededAt: '2026-12-21T05:45:00+00:00',
        note: 'I wait by the pharmacy.',
        estDetourS: 240,
        timeDeltaS: -300,
        invited: false,
      },
      expect.objectContaining({ id: PIN_2, invited: true }),
    ]);
  });

  it('reads an empty list, and a row with no note or no locality', () => {
    expect(parsePassengerPins([])).toEqual([]);
    const pins = parsePassengerPins([
      row({
        note: null,
        area: { centre: { lat: 33.9, lng: 35.5 }, radius_m: 1000, locality: null },
      }),
    ]);
    expect(pins?.[0]?.note).toBeNull();
    expect(pins?.[0]?.area.locality).toBeNull();
  });

  it('drops a key it does not know (no e-mail, role, faculty, exact point) from the value', () => {
    const pins = parsePassengerPins([
      row({
        pin: { lat: 33.91, lng: 35.51 },
        passenger: {
          first_name: 'Maya',
          last_name: 'Khoury',
          verified: false,
          email: 'maya@usj.test',
          faculty: 'FE',
        },
      }),
    ]);
    expect(JSON.stringify(pins)).not.toMatch(/maya@|faculty|"pin"|33\.91/);
    expect(pins?.[0]?.passenger.verified).toBe(false);
  });

  it.each([
    ['an answer that is not a list', { rows: [] }],
    ['null', null],
    [
      'an area radius just under the 500 m floor',
      [row({ area: { centre: { lat: 1, lng: 1 }, radius_m: 499, locality: null } })],
    ],
    [
      'a latitude below -90',
      [row({ area: { centre: { lat: -91, lng: 1 }, radius_m: 500, locality: null } })],
    ],
    [
      'a row with no note key',
      [Object.fromEntries(Object.entries(row()).filter(([k]) => k !== 'note'))],
    ],
    [
      'more than the 20 rows the server caps at',
      Array.from({ length: 21 }, (_, i) =>
        row({ passenger_request_id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` }),
      ),
    ],
    ['the same pin twice', [row(), row()]],
    ['a pin id that is not a uuid', [row({ passenger_request_id: 'p1' })]],
    [
      'a missing invited flag',
      [Object.fromEntries(Object.entries(row()).filter(([k]) => k !== 'invited'))],
    ],
    ['an invited flag that is not a boolean', [row({ invited: 'yes' })]],
    ['an unknown time kind', [row({ time_kind: 'whenever' })]],
    ['a needed time that is not an instant', [row({ needed_at: 'tomorrow' })]],
    [
      'an empty first name',
      [row({ passenger: { first_name: '', last_name: 'K', verified: true } })],
    ],
    ['a missing verified flag', [row({ passenger: { first_name: 'Maya', last_name: 'K' } })]],
    [
      'an area radius of zero',
      [row({ area: { centre: { lat: 1, lng: 1 }, radius_m: 50, locality: null } })],
    ],
    [
      'a centre off the globe',
      [row({ area: { centre: { lat: 91, lng: 1 }, radius_m: 500, locality: null } })],
    ],
    [
      'a longitude off the globe',
      [row({ area: { centre: { lat: 1, lng: 181 }, radius_m: 500, locality: null } })],
    ],
    [
      'an empty last name',
      [row({ passenger: { first_name: 'Maya', last_name: '', verified: true } })],
    ],
    [
      'an empty locality',
      [row({ area: { centre: { lat: 1, lng: 1 }, radius_m: 500, locality: '' } })],
    ],
    [
      'the same pin twice in different letter case',
      [row({ passenger_request_id: PIN.toUpperCase() }), row()],
    ],
    ['a negative detour', [row({ est_detour_s: -1 })]],
    ['a fractional time delta', [row({ time_delta_s: 1.5 })]],
    ['one bad row among good ones', [row(), row({ passenger_request_id: PIN_2, invited: null })]],
  ])('is null for %s', (_name, answer) => {
    expect(parsePassengerPins(answer)).toBeNull();
  });
});
