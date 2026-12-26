// M28's plain data (05 M28, S0-104; 08 V-9): what the map draws and the sheet's rows say, from the pins
// usePassengerPins reads. Pure.
import type { PassengerPin } from '@cousj/api-client';
import { detourMinutes, pinAreas, pinTime, selectedPinId } from '../find-passengers';

const pin = (id: string, over: Partial<PassengerPin> = {}): PassengerPin => ({
  id,
  passenger: { firstName: 'Maya', lastName: 'Khoury', verified: true },
  area: { centre: { lat: 33.9, lng: 35.6 }, radiusM: 500, locality: 'Jounieh' },
  timeKind: 'arrive_by',
  neededAt: '2026-12-21T05:55:00Z',
  note: null,
  estDetourS: 240,
  timeDeltaS: 0,
  invited: false,
  ...over,
});

describe('pinTime', () => {
  it('is the time the passenger needs, in Beirut time (UTC+2 in winter)', () => {
    expect(pinTime(pin('a'))).toBe('07:55');
    expect(pinTime(pin('a', { neededAt: '2026-06-21T05:55:00Z' }))).toBe('08:55');
  });
});

describe('detourMinutes', () => {
  it('rounds the bucketed estimate to whole minutes and never says less than one', () => {
    expect(detourMinutes(0)).toBe(1);
    expect(detourMinutes(29)).toBe(1);
    expect(detourMinutes(89)).toBe(1);
    expect(detourMinutes(90)).toBe(2);
    expect(detourMinutes(240)).toBe(4);
    expect(detourMinutes(630)).toBe(11);
  });
});

describe('selectedPinId', () => {
  it('is the first row by default, and the first again when the chosen one is gone', () => {
    const pins = [pin('a'), pin('b')];
    expect(selectedPinId(pins, null)).toBe('a');
    expect(selectedPinId(pins, 'b')).toBe('b');
    expect(selectedPinId(pins, 'gone')).toBe('a');
    expect(selectedPinId([], 'a')).toBeNull();
  });
});

describe('pinAreas', () => {
  it("labels each area with the screen's words for the time", () => {
    const [area] = pinAreas([pin('a')], 'a', (time) => `by ${time}`);
    expect(area?.label).toBe(`by ${pinTime(pin('a'))}`);
  });

  it('draws each pin as its area, with the time for its label and the chosen one selected', () => {
    const areas = pinAreas(
      [
        pin('a'),
        pin('b', { area: { centre: { lat: 33.95, lng: 35.61 }, radiusM: 1000, locality: null } }),
      ],
      'b',
    );
    expect(areas).toEqual([
      { id: 'a', centre: { lat: 33.9, lng: 35.6 }, radiusM: 500, label: '07:55', selected: false },
      {
        id: 'b',
        centre: { lat: 33.95, lng: 35.61 },
        radiusM: 1000,
        label: '07:55',
        selected: true,
      },
    ]);
  });

  it('carries no name, note or locality to the map', () => {
    const [area] = pinAreas([pin('a', { note: 'Bring a bag' })], 'a');
    expect(Object.keys(area ?? {}).sort()).toEqual([
      'centre',
      'id',
      'label',
      'radiusM',
      'selected',
    ]);
  });

  it('is empty for no pins', () => {
    expect(pinAreas([], null)).toEqual([]);
  });
});
