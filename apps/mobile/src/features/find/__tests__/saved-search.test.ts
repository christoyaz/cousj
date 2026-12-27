// What "Alert me about new matches" saves from a search (05 M23; review-log X7-2), and the search a saved ride
// opens with (its alert's /find/results?saved=). Times are Beirut wall clock; fictitious places only.
import type { Campus, SavedSearch } from '@cousj/api-client';
import { rideFromSearch, searchFromRide } from '../saved-search';
import type { FindSearch } from '../session';

const search = (direction: 'to_campus' | 'from_campus', localTime: string): FindSearch => ({
  query: {
    direction,
    campusId: 'c1',
    pin: { lat: 33.9, lng: 35.5 },
    localDate: '2026-12-21', // a Monday
    localTime,
  },
  campus: { shortName: 'CXA North Hill', code: 'CXA' },
  place: { label: 'Zouk Mosbeh, main road', lat: 33.9, lng: 35.5 },
});

describe('rideFromSearch', () => {
  it('to a campus: the day of the week, and arrivals in the half hour up to the asked time', () => {
    expect(rideFromSearch(search('to_campus', '07:55'))).toEqual({
      campusId: 'c1',
      direction: 'to_campus',
      pin: { lat: 33.9, lng: 35.5 },
      pointLabel: 'Zouk Mosbeh, main road',
      weekdays: 1,
      windowStart: '07:25',
      windowEnd: '07:55',
    });
  });

  it('from a campus: half an hour either side of the asked time', () => {
    expect(rideFromSearch(search('from_campus', '17:30'))).toMatchObject({
      windowStart: '17:00',
      windowEnd: '18:00',
    });
  });

  it('keeps the window inside the day', () => {
    expect(rideFromSearch(search('from_campus', '00:10'))).toMatchObject({
      windowStart: '00:00',
      windowEnd: '00:40',
    });
    expect(rideFromSearch(search('from_campus', '23:50'))).toMatchObject({
      windowStart: '23:20',
      windowEnd: '23:59',
    });
  });
});

const ride: SavedSearch = {
  id: 's1',
  campusId: 'c1',
  direction: 'to_campus',
  pin: { lat: 33.9, lng: 35.5 },
  pointLabel: 'Gemmayzeh',
  weekdays: 4, // Wednesday
  windowStart: '07:25',
  windowEnd: '07:55',
};
const campus = { id: 'c1', code: 'CXA', short_name: 'CXA North Hill' } as unknown as Campus;
// Monday 21 December 2026, 10:00 in Beirut.
const now = new Date('2026-12-21T08:00:00Z');

describe('searchFromRide', () => {
  it('searches the next of its days, at the end of the window to a campus', () => {
    expect(searchFromRide(ride, campus, now)).toEqual({
      query: {
        direction: 'to_campus',
        campusId: 'c1',
        pin: { lat: 33.9, lng: 35.5 },
        localDate: '2026-12-23',
        localTime: '07:55',
      },
      campus: { shortName: 'CXA North Hill', code: 'CXA' },
      place: { label: 'Gemmayzeh', lat: 33.9, lng: 35.5 },
    });
  });

  it('from a campus, searches the middle of the window', () => {
    const from = {
      ...ride,
      direction: 'from_campus' as const,
      windowStart: '17:00',
      windowEnd: '18:30',
    };
    expect(searchFromRide(from, campus, now)?.query.localTime).toBe('17:45');
  });

  it('takes today when the time is still ahead, else the same day next week', () => {
    const monday = { ...ride, weekdays: 1, windowEnd: '11:00' };
    expect(searchFromRide(monday, campus, now)?.query.localDate).toBe('2026-12-21');
    expect(searchFromRide({ ...ride, weekdays: 1 }, campus, now)?.query.localDate).toBe(
      '2026-12-28',
    );
  });

  it('takes today while the window is still open, five minutes ahead once its middle has passed', () => {
    const from = {
      ...ride,
      direction: 'from_campus' as const,
      weekdays: 1,
      windowStart: '17:00',
      windowEnd: '18:00',
    };
    // Monday 17:35:20 in Beirut.
    const found = searchFromRide(from, campus, new Date('2026-12-21T15:35:20Z'));
    expect(found?.query).toMatchObject({ localDate: '2026-12-21', localTime: '17:41' });
    // 17:56, too little of the window is left to search: next week.
    const almost = searchFromRide(from, campus, new Date('2026-12-21T15:56:00Z'));
    expect(almost?.query.localDate).toBe('2026-12-28');
    // 18:00:30, the window is over: next week, at its middle.
    const late = searchFromRide(from, campus, new Date('2026-12-21T16:00:30Z'));
    expect(late?.query).toMatchObject({ localDate: '2026-12-28', localTime: '17:30' });
  });

  it('keeps the searched time inside the hours a search takes', () => {
    const early = { ...ride, windowStart: '03:00', windowEnd: '04:00' };
    const late = { ...ride, windowStart: '23:00', windowEnd: '23:59' };
    expect(searchFromRide(early, campus, now)?.query.localTime).toBe('05:00');
    expect(searchFromRide(late, campus, now)?.query.localTime).toBe('22:59');
  });

  it('from an alert, searches the matched trip’s own day, not an earlier one of the same weekday', () => {
    const monday = { ...ride, weekdays: 1 };
    // Monday 07:36 in Beirut: today's window is still open, but the matched trip leaves next Monday at 07:00.
    const early = new Date('2026-12-21T05:36:00Z');
    expect(searchFromRide(monday, campus, early, '2026-12-28T05:00:00Z')?.query).toMatchObject({
      localDate: '2026-12-28',
      localTime: '07:36',
    });
  });

  it('ignores a matched trip that has left or a malformed time', () => {
    for (const at of ['2026-12-20T05:00:00Z', 'soon', undefined]) {
      expect(searchFromRide(ride, campus, now, at)?.query.localDate).toBe('2026-12-23');
    }
  });

  it('never asks past the seven days a search takes', () => {
    const monday = { ...ride, weekdays: 1 };
    // Monday 07:51: today's window is nearly over, and next Monday 07:55 is 4 minutes too far.
    const found = searchFromRide(monday, campus, new Date('2026-12-21T05:51:00Z'));
    expect(found?.query).toMatchObject({ localDate: '2026-12-28', localTime: '07:51' });
  });
});
