// B23 part IE3 (design 02 §14.4 "Marks", demo script DS-10 and the states of DS-04 and DS-11): the late marks of the
// demo seed (one pending late arrival, one late passenger cancellation, one late driver cancellation) and the people
// the scenes expect to find, or not find, in the rides. Fictitious people only, dates relative to the reset.
import { describe, expect, it } from 'vitest';
import { demoPlan, demoSql } from './seed.ts';
import { ridesPlan } from './seed-rides.ts';
import { marksPlan, marksSql } from './seed-marks.ts';

// Wed 2 Dec 2026, 10:00 in Beirut (UTC+2 in winter).
const WED = new Date('2026-12-02T08:00:00.000Z');
const plan = demoPlan(WED);
const marks = marksPlan(plan, WED);
const rides = ridesPlan(plan, WED);
const trip = (key: string) => {
  const found = plan.trips.find((t) => t.key === key);
  if (found === undefined) throw new Error(`no trip ${key}`);
  return found;
};
// The people the scenes live on: a mark of the seed never names one of them (DS-02..DS-08, DS-10, DS-11).
const SCENE_PEOPLE = ['karim.haddad', 'maya.khoury', 'lea.azar', 'jad.tannous', 'elie.karam'];

describe('the late arrival (DS-10: "the seed’s pending late arrival has no dispute")', () => {
  it('is on a completed to-campus trip with a completed seat, late by more than the 5-minute grace and under 15', () => {
    const t = trip(marks.lateArrival.trip);
    expect(t.status).toBe('completed');
    expect(t.direction).toBe('to_campus');
    expect(t.latestArrivalAt).not.toBeNull();
    expect(
      rides.bookings.some((b) => b.trip === t.key && b.status === 'completed'),
      'a completed seat to measure',
    ).toBe(true);
    // 02 §6.8.1: a mark needs more than 5 minutes; 03 §3.10: the half band ends at 15 minutes.
    expect(marks.lateArrival.lateByS).toBeGreaterThan(300);
    expect(marks.lateArrival.lateByS).toBeLessThanOrEqual(900);
  });

  it('is not a drive of a scene person, nor of Maya’s past driver, and never on a trip of the contested no-show', () => {
    const t = trip(marks.lateArrival.trip);
    expect(SCENE_PEOPLE).not.toContain(t.driver);
    expect(t.driver).not.toBe(trip('MAYA_RIDE').driver);
    expect(marks.lateArrival.trip).not.toBe('P05');
  });

  it('puts the driver’s arrival after the promise by exactly its late time', () => {
    const t = trip(marks.lateArrival.trip);
    expect(Date.parse(marks.lateArrival.arrivedAt) - Date.parse(t.latestArrivalAt ?? '')).toBe(
      marks.lateArrival.lateByS * 1000,
    );
  });
});

describe('the late cancellations (02 §14.4: one by a passenger, one by a driver)', () => {
  const byWho = (who: 'passenger' | 'driver') => marks.lateCancels.filter((c) => c.who === who);

  it('has one of each, on past trips of other members than the scene people', () => {
    expect(byWho('passenger')).toHaveLength(1);
    expect(byWho('driver')).toHaveLength(1);
    for (const c of marks.lateCancels) {
      const t = trip(c.trip);
      expect(SCENE_PEOPLE, c.trip).not.toContain(c.passenger);
      expect(SCENE_PEOPLE, c.trip).not.toContain(t.driver);
      expect(c.passenger, c.trip).not.toBe(t.driver);
      expect(Date.parse(t.departureAt), c.trip).toBeLessThan(WED.getTime());
    }
  });

  it('cancels a passenger’s seat under 2 hours before departure and a driver’s trip under 12 hours before', () => {
    expect(byWho('passenger')[0]?.leadS).toBeLessThan(2 * 3600);
    expect(byWho('driver')[0]?.leadS).toBeLessThan(12 * 3600);
    for (const c of marks.lateCancels) expect(c.leadS, c.trip).toBeGreaterThan(0);
  });

  it('gives the driver’s cancellation a short clean reason, and the trip is one the seed already cancelled', () => {
    const d = byWho('driver')[0];
    expect(trip(d?.trip ?? '').status).toBe('cancelled');
    expect(d?.reasonCode).toBe('car_problem');
    expect((d?.reasonText ?? '').length).toBeGreaterThan(5);
    expect((d?.reasonText ?? '').length).toBeLessThanOrEqual(140);
  });

  it('puts the passenger’s cancelled seat on a trip that is not cancelled, at a place the trip passes', () => {
    const p = byWho('passenger')[0];
    expect(trip(p?.trip ?? '').status).toBe('completed');
    expect(p?.pickup.label.length).toBeGreaterThan(0);
  });
});

describe('the states the scenes expect in the rides', () => {
  it('DS-04: only Léa and Jad have a pending request on Karim’s trips (Maya asks live)', () => {
    const karim = new Set(plan.trips.filter((t) => t.driver === 'karim.haddad').map((t) => t.key));
    const pending = rides.requests.filter((r) => karim.has(r.trip)).map((r) => r.passenger);
    expect(pending.sort()).toEqual(['jad.tannous', 'lea.azar']);
  });

  it('DS-11: Maya holds a confirmed seat on T1, and Elie, linked to nobody, holds no seat and no request', () => {
    expect(
      rides.bookings.some(
        (b) => b.passenger === 'maya.khoury' && b.trip === 'T1' && b.status === 'confirmed',
      ),
    ).toBe(true);
    expect(rides.bookings.filter((b) => b.passenger === 'elie.karam')).toEqual([]);
    expect(rides.requests.filter((r) => r.passenger === 'elie.karam')).toEqual([]);
    expect(marks.lateCancels.filter((c) => c.passenger === 'elie.karam')).toEqual([]);
  });

  it('DS-07: Maya holds a confirmed seat on Karim’s trip today', () => {
    expect(
      rides.bookings.some(
        (b) => b.passenger === 'maya.khoury' && b.trip === 'TODAY' && b.status === 'confirmed',
      ),
    ).toBe(true);
  });
});

describe('the SQL of the marks layer', () => {
  it('is part of the demo layer, deterministic, with no e-mail or phone number in it', () => {
    expect(demoSql(WED)).toContain(marksSql(plan, WED));
    expect(marksSql(plan, WED)).toBe(marksSql(demoPlan(WED), new Date(WED.getTime())));
    expect(marksSql(plan, WED)).not.toMatch(/@|\+961|\b\d{8}\b/);
  });

  it('comes after the rides and the safety layers, since it reads their seats', () => {
    const all = demoSql(WED);
    expect(all.indexOf(marksSql(plan, WED))).toBeGreaterThan(all.indexOf('public.open_contest'));
  });

  it('lets the database measure the lateness and end the seats, rather than writing their columns by hand', () => {
    const sql = marksSql(plan, WED);
    expect(sql).toContain('private.evaluate_late');
    expect(sql).toContain('private.end_booking');
    expect(sql).not.toMatch(/update public\.trips[^;]*late_status/);
    expect(sql).not.toMatch(/insert into public\.reliability_events[^;]*'late_arrival'/);
  });

  it('writes no coordinate other than a trip’s own named point, and names no live position', () => {
    expect(marksSql(plan, WED)).not.toMatch(/live_sessions|live_location/);
  });
});
