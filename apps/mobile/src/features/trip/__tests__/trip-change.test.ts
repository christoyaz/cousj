// M32's rows from the server's last change (05 M32, S0-111; B36): the departure and the arrival as old → new, the
// passenger's own pickup as the new time only (the server sends no old pickup), and nothing for a field a
// passenger has no line for (the seats, the note, the driver's own pin). Times are Beirut clock times.
import type { TripChange } from '@cousj/api-client';
import { changeRows, isBackToAgreed } from '../trip-change';

const base: TripChange = {
  changeId: 7,
  editSeq: 2,
  createdAt: '2026-12-21T10:00:00+00:00',
  acknowledged: false,
  fields: [],
  newPickupEtaAt: null,
};

describe('changeRows', () => {
  it('reads the departure and the arrival as old → new instants', () => {
    const rows = changeRows(
      {
        ...base,
        fields: [
          {
            name: 'departure_at',
            old: '2026-12-28T05:25:00+00:00',
            new: '2026-12-28T05:35:00+00:00',
          },
          {
            name: 'latest_arrival_at',
            old: '2026-12-28T06:05:00+00:00',
            new: '2026-12-28T06:15:00+00:00',
          },
        ],
        newPickupEtaAt: '2026-12-28T05:49:00+00:00',
      },
      'to_campus',
    );
    expect(rows).toEqual({
      departure: { old: new Date('2026-12-28T05:25:00Z'), new: new Date('2026-12-28T05:35:00Z') },
      arrival: { old: new Date('2026-12-28T06:05:00Z'), new: new Date('2026-12-28T06:15:00Z') },
      pickup: new Date('2026-12-28T05:49:00Z'),
    });
  });

  it('leaves out the lines a passenger has none for, and an empty list is no rows at all', () => {
    const rows = changeRows(
      {
        ...base,
        fields: [
          { name: 'seats_total', old: 2, new: 3 },
          { name: 'notes', old: null, new: 'Blue car' },
          { name: 'home_pin_moved_m', old: null, new: 400 },
        ],
      },
      'to_campus',
    );
    expect(rows).toEqual({ departure: null, arrival: null, pickup: null });
  });

  it('shows no pickup when no time moved: the server always sends the current pickup, which is no change', () => {
    const rows = changeRows(
      {
        ...base,
        fields: [{ name: 'seats_total', old: 2, new: 3 }],
        newPickupEtaAt: '2026-12-28T05:49:00+00:00',
      },
      'to_campus',
    );
    expect(rows.pickup).toBeNull();
  });

  it('shows the pickup when only the home pin moved, which moves the pickup with no time field', () => {
    const rows = changeRows(
      {
        ...base,
        fields: [{ name: 'home_pin_moved_m', old: null, new: 300 }],
        newPickupEtaAt: '2026-12-28T05:49:00+00:00',
      },
      'to_campus',
    );
    expect(rows).toEqual({
      departure: null,
      arrival: null,
      pickup: new Date('2026-12-28T05:49:00Z'),
    });
  });

  it('keeps a new value whose old one is null, as the new value alone', () => {
    const rows = changeRows(
      {
        ...base,
        fields: [{ name: 'departure_at', old: null, new: '2026-12-28T05:35:00+00:00' }],
      },
      'from_campus',
    );
    expect(rows.departure).toEqual({ old: null, new: new Date('2026-12-28T05:35:00Z') });
  });

  it('shows no pickup on a trip from the campus and no arrival without a new one', () => {
    const rows = changeRows(
      {
        ...base,
        fields: [{ name: 'latest_arrival_at', old: '2026-12-28T06:05:00+00:00', new: null }],
        newPickupEtaAt: '2026-12-28T05:49:00+00:00',
      },
      'from_campus',
    );
    expect(rows).toEqual({ departure: null, arrival: null, pickup: null });
  });
});

describe('changeRows, a change that was changed back', () => {
  it('keeps the pickup time on a trip to the campus, and has none on one from it', () => {
    const change = { ...base, fields: [], newPickupEtaAt: '2026-12-28T05:49:00+00:00' };
    expect(changeRows(change, 'to_campus').pickup).toEqual(new Date('2026-12-28T05:49:00Z'));
    expect(changeRows(change, 'from_campus').pickup).toBeNull();
  });
});

describe('isBackToAgreed', () => {
  it('is true only when the merged change has no field left: every value is back', () => {
    expect(isBackToAgreed({ ...base, fields: [] })).toBe(true);
  });
  it('is false while any field is still changed, shown to a passenger or not', () => {
    expect(
      isBackToAgreed({
        ...base,
        fields: [
          {
            name: 'departure_at',
            old: '2026-12-28T05:25:00+00:00',
            new: '2026-12-28T05:35:00+00:00',
          },
        ],
      }),
    ).toBe(false);
    expect(isBackToAgreed({ ...base, fields: [{ name: 'seats_total', old: 2, new: 3 }] })).toBe(
      false,
    );
    expect(
      isBackToAgreed({ ...base, fields: [{ name: 'home_pin_moved_m', old: null, new: 300 }] }),
    ).toBe(false);
  });
});
