// B37 8e-2 (03 §3.6 step 2 as built): a standing seat's week that the renewal could not book is told to each side in one
// sentence that names no cause. The passenger's reads "Your weekly seat on {date} couldn't be booked" and "Look for another ride
// for that day."; the driver's reads "One weekly seat on {date} wasn't renewed" and, only when the seat is open to others
// (ctx seat_open), "It's open to other passengers." Neither names a person or a reason. Every id is fictitious.
import en from '@cousj/i18n/en.json';
import type { TFunction } from 'i18next';
import { createI18n } from '../../../lib/i18n';
import { inboxText } from '../inbox-text';

let t: TFunction;
beforeAll(async () => {
  t = (await createI18n(en)).t;
});
const TRIP = '00000000-0000-4000-8000-0000000000b1';
const read = (type: string, ctx: Record<string, string | boolean>) =>
  inboxText(t, type, ctx, new Map());

describe('the passenger, booking.renewal_skipped', () => {
  it('names the date and tells the passenger to look for another ride', () => {
    const row = read('booking.renewal_skipped', {
      trip_id: TRIP,
      departure_at: '2027-06-28T04:30:00Z',
    });
    expect(row.title).toMatch(/^Your weekly seat on .*28.* couldn't be booked$/);
    expect(row.description).toBe('Look for another ride for that day.');
  });
  it('keeps the same sentence without a date when the ctx lacks one', () => {
    const row = read('booking.renewal_skipped', { trip_id: TRIP });
    expect(row.title).toBe("Your weekly seat couldn't be booked");
    expect(row.description).toBe('Look for another ride for that day.');
  });
});

describe('the driver, series_booking.week_skipped', () => {
  const at = { trip_id: TRIP, departure_at: '2027-06-28T04:30:00Z' };
  it('says the seat is open to others when the ctx says so', () => {
    const row = read('series_booking.week_skipped', { ...at, seat_open: true });
    expect(row.title).toMatch(/^One weekly seat on .*28.* wasn't renewed$/);
    expect(row.description).toBe("It's open to other passengers.");
  });
  it('leaves that sentence out when the car is full or the trip is not running', () => {
    const row = read('series_booking.week_skipped', { ...at, seat_open: false });
    expect(row.title).toMatch(/wasn't renewed$/);
    expect(row.description ?? '').not.toContain('open to other passengers');
  });
  it('leaves it out when the ctx does not say', () => {
    expect(read('series_booking.week_skipped', at).description ?? '').not.toContain('open');
  });
});
