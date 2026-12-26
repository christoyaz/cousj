// B76 (X4): the demo seed's ratings (design 02 §14.4 "Ratings", demo script DS-X4-1): 8 on completed trips, 6
// revealed, 2 one-sided and hidden, and Karim with at least 3 revealed, so his average shows on his person card.
// Fictitious people only, dates relative to the reset.
import { describe, expect, it } from 'vitest';
import { demoPlan, demoSql } from './seed.ts';
import { ratingsPlan, ratingsSql } from './seed-ratings.ts';
import { ridesPlan } from './seed-rides.ts';

// Wed 2 Dec 2026, 10:00 in Beirut (UTC+2 in winter).
const WED = new Date('2026-12-02T08:00:00.000Z');
const plan = demoPlan(WED);
const ratings = ratingsPlan(plan, WED);
const rides = ridesPlan(plan, WED);
const revealed = ratings.filter((r) => r.revealedAt !== null);
const driverOf = (trip: string) => plan.trips.find((t) => t.key === trip)?.driver;

describe('the demo ratings', () => {
  it('are 8, 6 of them revealed, each between the driver and the passenger of a completed seat', () => {
    expect(ratings).toHaveLength(8);
    expect(revealed).toHaveLength(6);
    for (const r of ratings) {
      const seat = rides.bookings.find((b) => b.id === r.bookingId);
      expect(seat?.status).toBe('completed');
      expect(new Set([r.rater, r.ratee])).toEqual(
        new Set([seat?.passenger, driverOf(seat?.trip ?? '')]),
      );
      expect(r.rateeRole).toBe(r.ratee === driverOf(seat?.trip ?? '') ? 'driver' : 'passenger');
    }
  });

  it('reveals in pairs, and leaves a hidden rating one-sided', () => {
    const seats = (list: typeof ratings) => list.map((r) => r.bookingId).sort();
    for (const id of seats(revealed)) {
      expect(revealed.filter((r) => r.bookingId === id)).toHaveLength(2);
    }
    for (const r of ratings.filter((x) => x.revealedAt === null)) {
      expect(ratings.filter((x) => x.bookingId === r.bookingId)).toHaveLength(1);
    }
  });

  it('gives Karim 3 revealed ratings as a driver', () => {
    expect(revealed.filter((r) => r.ratee === 'karim.haddad')).toHaveLength(3);
  });

  it('keeps every instant in the past, the window 7 days after the arrival', () => {
    for (const r of ratings) {
      const seat = rides.bookings.find((b) => b.id === r.bookingId);
      const arrived = Date.parse(
        plan.trips.find((t) => t.key === seat?.trip)?.plannedArrivalAt ?? '',
      );
      expect(Date.parse(r.createdAt)).toBeLessThan(WED.getTime());
      if (r.revealedAt !== null) expect(Date.parse(r.revealedAt)).toBeLessThan(WED.getTime());
      expect(Date.parse(r.windowClosesAt) - arrived).toBe(7 * 24 * 3_600_000);
    }
  });

  it('uses only a driver tag about a driver', () => {
    for (const r of ratings.filter((x) => x.rateeRole === 'passenger')) {
      expect(r.tags.every((t) => t === 'punctual' || t === 'friendly')).toBe(true);
    }
  });

  it('is in the seed, refreshes each rated member, and leaves features.ratings alone', () => {
    const sql = ratingsSql(plan, WED);
    expect(demoSql(WED)).toContain(sql);
    expect(sql).toContain('private.refresh_rating');
    expect(sql).not.toContain('features.ratings');
  });
});
