// B104 (design 02 §14.4, BUILD-STEPS B104): believable density on every campus, both ways, and two weeks of past
// commutes. Core part only: no extras (ratings, wallet), and no trip a demo scene reads is changed or joined by one
// that could take its place in a result list. Fictitious people only, dates relative to the reset.
import { describe, expect, it } from 'vitest';
import { demoPlan, demoSql, nearestKm } from './seed.ts';
import { ridesPlan } from './seed-rides.ts';

// Wed 2 Dec 2026, 10:00 in Beirut (UTC+2 in winter).
const WED = new Date('2026-12-02T08:00:00.000Z');
const plan = demoPlan(WED);
const rides = ridesPlan(plan, WED);
const CAMPUSES = ['CSM', 'CFDSS', 'CST', 'CSH', 'CIS', 'CLN', 'CLS', 'CZB', 'CZB-TAA'];
const upcoming = (t: { departureAt: string; status: string }) =>
  Date.parse(t.departureAt) > WED.getTime() && t.status === 'scheduled';
const DAY = 86_400_000;

describe('density: every campus has a driver both ways', () => {
  it('has an upcoming one-off trip to and from each of the 9 campuses', () => {
    // The one-off trips alone: the weekly series make none on a holiday (24 Dec to 3 Jan), so they cannot be counted on.
    for (const campus of CAMPUSES) {
      for (const direction of ['to_campus', 'from_campus'] as const) {
        const n = plan.trips.filter(
          (t) => t.campus === campus && t.direction === direction && upcoming(t),
        ).length;
        expect(n, `${campus} ${direction}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('puts no new trip to a campus on a day a demo scene searches it (DS-04, DS-06 results are unchanged)', () => {
    const scene = [
      'T1',
      'T2',
      'TODAY',
      'FIND01',
      'U05',
      'U06',
      'U07',
      'U08',
      'U09',
      'U10',
      'U11',
      'U12',
    ];
    const toCampus = plan.trips.filter((t) => t.direction === 'to_campus' && upcoming(t));
    expect(toCampus.map((t) => t.key).sort()).toEqual([...scene.filter((k) => k !== 'U12')].sort());
    // None leaves CST on a Wednesday between 12:30 and 13:30 towards Dbayeh exit (demo script §8.2 (3)).
    for (const t of plan.trips.filter((x) => x.campus === 'CST' && x.direction === 'from_campus')) {
      const hour =
        new Date(t.departureAt).getUTCHours() + 2 + new Date(t.departureAt).getUTCMinutes() / 60;
      const weekday = new Date(Date.parse(t.departureAt) + 2 * 3_600_000).getUTCDay();
      expect(weekday === 3 && hour >= 12.5 && hour <= 13.5, t.key).toBe(false);
    }
  });

  it('puts the end of each from-campus trip on its own line, with a seat to offer', () => {
    for (const t of plan.trips.filter((x) => x.direction === 'from_campus')) {
      expect(nearestKm(t.line, [t.start.lon, t.start.lat]), t.key).toBeLessThan(0.05);
      expect(t.seats, t.key).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('density: two weeks of past commutes', () => {
  const past = plan.trips.filter((t) => Date.parse(t.departureAt) < WED.getTime());

  it('reaches back 13 days: the oldest past trip is 12.5 to 13.5 days old', () => {
    const oldest = Math.min(...past.map((t) => Date.parse(t.departureAt)));
    expect(WED.getTime() - oldest).toBeGreaterThan(12.5 * DAY);
    expect(WED.getTime() - oldest).toBeLessThan(13.5 * DAY);
  });

  it('has at least 15 past trips, 12 completed, and still the lapsed and the cancelled one', () => {
    const count = (s: string) => past.filter((t) => t.status === s).length;
    expect(past.length).toBeGreaterThanOrEqual(15);
    expect(count('completed')).toBeGreaterThanOrEqual(12);
    expect([count('lapsed'), count('cancelled')]).toEqual([1, 1]);
  });

  it('gives each new past trip exactly one passenger, with a completed seat and its chat', () => {
    const old = past.filter((t) => Date.parse(t.departureAt) < WED.getTime() - 7 * DAY);
    expect(old.length).toBeGreaterThanOrEqual(5);
    for (const t of old) {
      expect(t.passengers, t.key).toHaveLength(1);
      const seats = rides.bookings.filter((b) => b.trip === t.key);
      expect(seats.map((b) => b.passenger).sort(), t.key).toEqual([...t.passengers].sort());
      for (const b of seats) {
        expect(b.status, t.key).toBe('completed');
        expect(b.messages.length, t.key).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('leaves Jad and the find-01 driver without the mark, and keeps generated drivers with no completed drive', () => {
    for (const name of ['jad.tannous', 'charbel.moussa'])
      expect(plan.members.find((m) => m.username === name)?.verifiedAt, name).toBeNull();
    const completedDrivers = new Set(
      plan.trips
        .filter((t) => t.status === 'completed' && t.passengers.length > 0)
        .map((t) => t.driver),
    );
    const unmarked = plan.members.filter(
      (m) =>
        m.username !== 'jad.tannous' &&
        ['charbel.moussa', 'lara.najjar', 'tarek.najjar', 'marc.najjar'].includes(m.username),
    );
    for (const m of unmarked) expect(completedDrivers.has(m.username), m.username).toBe(false);
  });
});

describe('density: the script', () => {
  it('is the same script for the same instant, twice', () => {
    expect(demoSql(WED)).toBe(demoSql(WED));
  });
});
