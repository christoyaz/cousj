// B23 part IE2 (design 02 §14.4, demo script §8.1 (1)): the weekly series of the demo seed and the live-location
// consent its drivers hold. Fictitious people only, dates relative to the reset.
import { describe, expect, it } from 'vitest';
import { demoPlan, demoSql } from './seed.ts';
import { seriesPlan, seriesSql } from './seed-series.ts';

// Wed 2 Dec 2026, 10:00 in Beirut (UTC+2 in winter).
const WED = new Date('2026-12-02T08:00:00.000Z');
const plan = demoPlan(WED);
const series = seriesPlan(plan, WED);

describe('the series follow the trips they repeat', () => {
  it('gives each series a driver of the plan, one id, valid ISO weekdays and a morning-to-evening time', () => {
    expect(new Set(series.map((s) => s.id)).size).toBe(series.length);
    for (const s of series) {
      expect(plan.members.find((m) => m.username === s.driver)?.driver, s.key).toBe(true);
      expect(s.weekdays, s.key).toEqual([...new Set(s.weekdays)].sort());
      expect(
        s.weekdays.every((d) => d >= 1 && d <= 7),
        s.key,
      ).toBe(true);
      // 03 DL-6: the local time keeps out of the 23:00–00:59 band; trip_series_departure_chk is 05:00–22:59
      expect(s.time >= '05:00' && s.time <= '22:59', s.key).toBe(true);
    }
  });

  it('promises an arrival to a campus, and none when leaving one (trip_series_promise_chk)', () => {
    for (const s of series) {
      if (s.direction === 'to_campus') {
        expect(s.latest, s.key).not.toBeNull();
        expect((s.latest ?? '') > s.time, s.key).toBe(true);
        expect((s.latest ?? '') <= '22:59', s.key).toBe(true);
      } else expect(s.latest, s.key).toBeNull();
    }
  });

  it('repeats a trip of the same driver, the other way when it is reversed', () => {
    for (const s of series) {
      const like = plan.trips.find((t) => t.key === s.like);
      expect(like?.driver, s.key).toBe(s.driver);
      expect(like?.campus, s.key).toBe(s.campus);
      expect(s.direction, s.key).toBe(
        s.reverse
          ? like?.direction === 'to_campus'
            ? 'from_campus'
            : 'to_campus'
          : like?.direction,
      );
    }
  });
});

describe('Karim’s series (demo script §8.1 (1))', () => {
  it('S1 runs Tuesday to Friday at 07:20 and promises CST by 08:05; his return runs Monday to Friday at 17:30', () => {
    const s1 = series.find((s) => s.key === 'S1');
    expect(s1?.driver).toBe('karim.haddad');
    expect(s1?.campus).toBe('CST');
    expect(s1?.direction).toBe('to_campus');
    expect(s1?.weekdays).toEqual([2, 3, 4, 5]);
    expect(s1?.time).toBe('07:20');
    expect(s1?.latest).toBe('08:05');
    const r1 = series.find((s) => s.key === 'R1');
    expect(r1?.direction).toBe('from_campus');
    expect(r1?.weekdays).toEqual([1, 2, 3, 4, 5]);
    expect(r1?.time).toBe('17:30');
  });

  it('no morning series of Karim runs on a Monday, so DS-02 can publish his Monday commute live', () => {
    for (const s of series.filter(
      (x) => x.driver === 'karim.haddad' && x.direction === 'to_campus',
    ))
      expect(s.weekdays, s.key).not.toContain(1);
  });
});

describe('the SQL of the series layer', () => {
  it('is part of the demo layer, deterministic, with no e-mail or phone number in it', () => {
    expect(demoSql(WED)).toContain(seriesSql(plan, WED));
    expect(seriesSql(plan, WED)).toBe(seriesSql(demoPlan(WED), new Date(WED.getTime())));
    expect(seriesSql(plan, WED)).not.toMatch(/@|\+961|\b\d{8}\b/);
  });

  it('records the live-location consent before the job makes any trip, and runs the job at the reset instant', () => {
    const sql = seriesSql(plan, WED);
    expect(sql).toContain("'live_location'");
    expect(sql).toContain('private.consent_version');
    const job = sql.indexOf('private.job_materialise_series');
    expect(job).toBeGreaterThan(sql.indexOf("'live_location'"));
    expect(sql).toContain(`private.job_materialise_series('${WED.toISOString()}'`);
    // a hand-made occurrence would skip the job's checks: the layer never inserts a trip itself
    expect(sql).not.toMatch(/insert into public\.trips/);
  });

  it('puts the series after the rides, which need the trips they would overlap', () => {
    const all = demoSql(WED);
    expect(all.indexOf('private.job_materialise_series')).toBeGreaterThan(
      all.indexOf('create_ride_request'),
    );
  });
});
