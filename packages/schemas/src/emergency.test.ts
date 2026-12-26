import { describe, expect, it } from 'vitest';
import { parseEmergencySettings, parseShareCard, parseSavedEmergency } from './emergency.ts';

const row = {
  number: '112',
  label: 'Police',
  service: 'Internal Security Forces',
  source_url: 'https://example.test/',
  checked_on: '2026-09-26',
};

describe('parseEmergencySettings', () => {
  const rows = (enabled: unknown, numbers: unknown) => [
    { key: 'features.urgence', value: enabled },
    { key: 'urgence.numbers', value: numbers },
  ];

  it('reads the flag and the numbers', () => {
    expect(parseEmergencySettings(rows(true, [row]))).toEqual({
      enabled: true,
      numbers: [{ number: '112', label: 'Police' }],
    });
  });

  it('keeps the flag when the list is broken, with no numbers', () => {
    expect(parseEmergencySettings(rows(true, [{ ...row, number: 'abc' }]))).toEqual({
      enabled: true,
      numbers: null,
    });
  });

  it('refuses an answer with no flag', () => {
    expect(parseEmergencySettings([])).toBeNull();
    expect(parseEmergencySettings('x')).toBeNull();
  });
});

describe('parseShareCard', () => {
  const base = {
    ref: 'A280',
    direction: 'to_campus',
    campus_short_name: 'CST',
    area_label: 'Kaslik',
    departure_at: '2026-12-25T05:30:00+00:00',
    latest_arrival_at: '2026-12-25T06:25:00+00:00',
    numbers: [row],
  };

  it('reads the car, and a card without one', () => {
    const car = {
      make: 'Zephyrine',
      model: 'Arc',
      category: 'compact',
      colour: 'grey',
      plate: 'X575000',
    };
    const driving = { ...base, relation: 'driver', passenger_names: [] };
    expect(parseShareCard({ ...driving, car })).toMatchObject({ car });
    expect(parseShareCard(driving)).toMatchObject({ car: null });
    // A car this app cannot read is left out: the card is for an emergency and stays.
    expect(parseShareCard({ ...driving, car: { ...car, colour: 'gold' } })).toMatchObject({
      ref: 'A280',
      car: null,
    });
  });

  it('reads a passenger card', () => {
    const card = parseShareCard({
      ...base,
      relation: 'passenger',
      driver_name: 'Karim Haddad',
      booking_status: 'confirmed',
      pickup_label: 'Kaslik',
      dropoff_label: null,
      pickup_at: '2026-12-25T05:37:00+00:00',
    });
    expect(card).toMatchObject({ relation: 'passenger', driverName: 'Karim Haddad', ref: 'A280' });
  });

  it('reads a driver card', () => {
    expect(
      parseShareCard({ ...base, relation: 'driver', passenger_names: ['Maya K'] }),
    ).toMatchObject({ relation: 'driver', passengerNames: ['Maya K'] });
  });

  it('refuses another shape', () => {
    expect(parseShareCard({ ...base, relation: 'stranger' })).toBeNull();
  });
});

describe('parseSavedEmergency', () => {
  it('gives back a copy of the right shape, and nothing for any other', () => {
    const copy = { enabled: true, numbers: [{ number: '112', label: 'Police' }] };
    expect(parseSavedEmergency(copy)).toEqual(copy);
    expect(parseSavedEmergency({ enabled: true, numbers: null })).toEqual({
      enabled: true,
      numbers: null,
    });
    expect(parseSavedEmergency({ enabled: true, numbers: '112' })).toBeNull();
    expect(parseSavedEmergency(null)).toBeNull();
  });
});
