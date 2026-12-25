// B23 parts a1 and a2 (design 02 §14.2–§14.4, demo script §8): the demo seed's people and trips. Fictitious
// people only (the personas of packages/test-fixtures/personas.json), dates relative to the reset, and the same
// bytes for the same reset instant.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { facultyRows, hostedCodes } from '../checks/lib/faculty-rows.ts';
import { read } from '../checks/lib/repo.ts';
import { referenceRowsSql } from '../checks/lib/reference-rows.ts';
import {
  CAMPUS_POINTS,
  addDays,
  beirutClock,
  beirutDate,
  demoPlaces,
  demoPlan,
  demoScript,
  demoSql,
  emailsOutsideTest,
  nearestKm,
  notMondayAfter,
  parseArgs,
  placesSql,
  pointNamed,
} from './seed.ts';

// Wed 2 Dec 2026, 10:00 in Beirut (UTC+2 in winter).
const WED = new Date('2026-12-02T08:00:00.000Z');
const plan = demoPlan(WED);
const member = (username: string) => {
  const found = plan.members.find((m) => m.username === username);
  if (found === undefined) throw new Error(`no member ${username}`);
  return found;
};
const trip = (key: string) => {
  const found = plan.trips.find((t) => t.key === key);
  if (found === undefined) throw new Error(`no trip ${key}`);
  return found;
};
const minutes = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / 60_000;

describe('Beirut dates (02 §14.2: relative to the reset, business time Asia/Beirut)', () => {
  it('reads the local day and clock in winter and in summer', () => {
    expect(beirutDate(new Date('2026-12-01T22:30:00Z'))).toBe('2026-12-02');
    expect(beirutDate(new Date('2026-07-01T21:30:00Z'))).toBe('2026-07-02');
    expect(beirutClock('2026-12-03T05:30:00.000Z')).toEqual({
      date: '2026-12-03',
      time: '07:30',
      weekday: 4,
    });
  });

  it('dates T1 and T2 on the first two days after the reset that are not a Monday (demo script §8.1 (5))', () => {
    // Saturday: Sunday and Tuesday; Sunday: Tuesday and Wednesday; any other day: the next two.
    expect(notMondayAfter('2026-12-05')).toBe('2026-12-06');
    expect(notMondayAfter('2026-12-06')).toBe('2026-12-08');
    expect(notMondayAfter('2026-12-02')).toBe('2026-12-03');
    for (const day of ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-02']) {
      const p = demoPlan(new Date(`${day}T08:00:00Z`));
      const one = p.trips.find((t) => t.key === 'T1');
      const two = p.trips.find((t) => t.key === 'T2');
      if (one === undefined || two === undefined) throw new Error('T1 or T2 missing');
      expect(one.occurrenceDate).toBe(notMondayAfter(day));
      expect(two.occurrenceDate).toBe(notMondayAfter(one.occurrenceDate));
      expect(beirutClock(one.departureAt).time).toBe('07:30');
      expect(beirutClock(two.departureAt).weekday).not.toBe(1);
    }
  });
});

describe('the Wednesday trip (demo script §8.2 (2): the CSH trip runs on Wednesdays)', () => {
  const wednesdayOf = (iso: string): string =>
    demoPlan(new Date(iso)).trips.find((t) => t.key === 'U06')?.occurrenceDate ?? '';

  it('takes the first Wednesday inside the horizon: the same morning before 07:30, else the next one', () => {
    expect(wednesdayOf('2026-12-02T04:00:00Z')).toBe('2026-12-02'); // Wed 06:00 Beirut
    expect(wednesdayOf('2026-12-02T08:00:00Z')).toBe('2026-12-09'); // Wed 10:00 Beirut
    expect(wednesdayOf('2026-12-03T08:00:00Z')).toBe('2026-12-09'); // Thursday
    expect(wednesdayOf('2026-12-07T08:00:00Z')).toBe('2026-12-09'); // Monday
    expect(wednesdayOf('2026-12-08T08:00:00Z')).toBe('2026-12-09'); // Tuesday
  });
});

describe('the demo seed is deterministic (B23: two runs give byte-identical output)', () => {
  it('gives the same bytes for the same reset instant, and other dates for another', () => {
    expect(demoSql(WED)).toBe(demoSql(new Date(WED.getTime())));
    expect(demoScript(WED)).toBe(demoScript(new Date(WED.getTime())));
    expect(demoSql(new Date('2026-12-09T08:00:00Z'))).not.toBe(demoSql(WED));
  });
});

describe('the people (02 §14.3, §12.1)', () => {
  it('seeds the 40 members of the persona file, never a refused persona', () => {
    expect(plan.members).toHaveLength(40);
    const groups = (g: string) => plan.members.filter((m) => m.group === g);
    expect([groups('student').length, groups('teacher').length, groups('psg').length]).toEqual([
      24, 10, 6,
    ]);
    const drivers = (g: string) => groups(g).filter((m) => m.driver).length;
    expect([drivers('student'), drivers('teacher'), drivers('psg')]).toEqual([8, 6, 2]);
    expect(plan.members.map((m) => m.username)).not.toContain('lookalike');
    expect(plan.members.map((m) => m.username)).not.toContain('foreign.tenant');
  });

  it('keeps every account fictitious: the demo tenant, .test e-mails, the demo flag', () => {
    for (const m of plan.members) {
      expect(m.tid).toBe(plan.tenant);
      expect(m.email).toMatch(/@(net\.)?demo\.usj\.test$/);
    }
    expect(plan.tenant).toBe('11111111-1111-4111-8111-111111111111');
    expect(demoSql(WED)).toContain('is_demo');
  });

  it('gives the staff roles and the account states of the fixtures', () => {
    expect(member('joseph.chahine').roles).toEqual(['admin']);
    expect(member('lina.fares').roles).toEqual(['moderator']);
    expect(member('tarek.daher').state).toBe('suspended');
    expect(member('omar.zein').state).toBe('banned');
    expect(member('yara.rizk').state).toBe('not_onboarded');
    expect(member('yara.rizk').homeCampus).toBeNull();
    for (const m of plan.members.filter((x) => x.state !== 'not_onboarded')) {
      expect(m.homeCampus, m.username).not.toBeNull();
    }
    expect(member('karim.haddad').driver).toBe(true);
    expect(member('maya.khoury').driver).toBe(false);
    expect(plan.blocks).toEqual([
      ['karim.haddad', 'ziad.hayek'],
      ['elie.karam', 'omar.zein'],
    ]);
  });

  it('gives every onboarded member a faculty of the reference seed, hosted at the home campus (02 §14.3)', () => {
    const kindOf = new Map(
      facultyRows(read('supabase/migrations/20261223080000_b23_faculty_rows.sql')).map((f) => [
        f.code,
        f.kind,
      ]),
    );
    const campuses = (
      JSON.parse(read('docs/design/campuses.json')) as {
        campuses: { code: string; faculties_hosted: string }[];
      }
    ).campuses;
    const hosted = (campus: string | null): string[] =>
      hostedCodes(campuses.find((c) => c.code === campus)?.faculties_hosted ?? '');
    for (const m of plan.members) {
      if (m.state === 'not_onboarded') continue;
      expect(m.faculty, m.username).not.toBeNull();
      expect(kindOf.has(m.faculty ?? ''), m.username).toBe(true);
      if (m.group === 'psg') {
        expect(kindOf.get(m.faculty ?? ''), m.username).toBe('service');
      } else {
        expect(kindOf.get(m.faculty ?? ''), m.username).not.toBe('service');
        expect(hosted(m.homeCampus), m.username).toContain(m.faculty);
      }
    }
    expect(plan.members.filter((m) => m.faculty === null).map((m) => m.username)).toEqual([
      'yara.rizk',
    ]);
    expect(demoSql(WED)).toMatch(/insert into public\.profiles \([^)]*faculty_code/);
  });

  it('stamps the Verified mark at the first completion, as the transitions would (02 §14.3, S0-38)', () => {
    for (const name of ['karim.haddad', 'maya.khoury', 'lea.azar', 'tarek.daher']) {
      expect(member(name).verifiedAt, name).not.toBeNull();
    }
    for (const name of ['jad.tannous', 'rana.nassar', 'elie.karam', 'ziad.hayek', 'yara.rizk']) {
      expect(member(name).verifiedAt, name).toBeNull();
    }
    // Karim drove T0 and T3; T3 is the older one.
    expect(member('karim.haddad').verifiedAt).toBe(trip('T3').plannedArrivalAt);
    expect(member('maya.khoury').verifiedAt).toBe(trip('T3').plannedArrivalAt);
    expect(member('lea.azar').verifiedAt).toBe(trip('T0').plannedArrivalAt);
  });
});

describe('the trips (02 §14.4, demo script §8)', () => {
  it("places Karim's T1, T2 and his trip today", () => {
    const t1 = trip('T1');
    expect(t1.id).toBe('a2800000-0000-4000-8000-000000000001');
    expect([t1.driver, t1.campus, t1.direction, t1.seats, t1.status]).toEqual([
      'karim.haddad',
      'CST',
      'to_campus',
      3,
      'scheduled',
    ]);
    expect(beirutClock(t1.departureAt)).toEqual({ date: '2026-12-03', time: '07:30', weekday: 4 });
    expect(trip('T2').id).toBe('a2800000-0000-4000-8000-000000000002');
    expect(trip('T2').campus).toBe('CSM');
    expect(trip('T2').occurrenceDate).toBe('2026-12-04');
    const today = trip('TODAY');
    expect(Date.parse(today.departureAt) - WED.getTime()).toBe(480_000);
    expect(today.latestArrivalAt && minutes(today.departureAt, today.latestArrivalAt)).toBe(50);
    expect([today.campus, today.start.label, today.seats]).toEqual(['CST', 'Kaslik exit', 3]);
  });

  it('has an upcoming trip to or from each of the 9 campuses', () => {
    const upcoming = plan.trips.filter((t) => t.status === 'scheduled');
    expect(new Set(upcoming.map((t) => t.campus))).toEqual(new Set(Object.keys(CAMPUS_POINTS)));
    expect(upcoming.some((t) => t.direction === 'from_campus')).toBe(true);
  });

  it('puts the driver without the mark on a Monday CST trip past Kaslik exit (§8.2 (1), 05 find-01)', () => {
    const find = trip('FIND01');
    const clock = beirutClock(find.departureAt);
    expect(clock.weekday).toBe(1);
    expect(find.campus).toBe('CST');
    const latest = beirutClock(find.latestArrivalAt ?? '').time;
    expect(latest >= '07:35' && latest <= '08:35').toBe(true);
    expect(nearestKm(find.line, [35.6267, 33.9817])).toBeLessThan(3);
    expect(member(find.driver).verifiedAt).toBeNull();
    expect(plan.trips.some((t) => t.driver === find.driver && t.status === 'completed')).toBe(
      false,
    );
  });

  it('keeps 13:00 clear: no trip leaves CST on a Wednesday between 12:30 and 13:30 (§8.2 (3))', () => {
    for (const t of plan.trips.filter((x) => x.campus === 'CST' && x.direction === 'from_campus')) {
      const clock = beirutClock(t.departureAt);
      expect(clock.weekday === 3 && clock.time >= '12:30' && clock.time <= '13:30').toBe(false);
    }
  });

  it('has the 10 past trips of the last 7 days: 8 completed, 1 lapsed, 1 cancelled', () => {
    // The week before them (B104, two weeks of commutes) has its own test in seed-density.test.ts.
    // Picked by key, not by date, so that the 7-day loop below can fail.
    const twoWeeks = ['D08', 'D09', 'D10', 'D11', 'D12'];
    const past = plan.trips.filter(
      (t) => Date.parse(t.departureAt) < WED.getTime() && !twoWeeks.includes(t.key),
    );
    expect(past).toHaveLength(10);
    const count = (s: string) => past.filter((t) => t.status === s).length;
    expect([count('completed'), count('lapsed'), count('cancelled')]).toEqual([8, 1, 1]);
    // "7 days ago" is a Beirut calendar day, whatever the hour of the reset.
    for (const t of past)
      expect(t.occurrenceDate >= addDays(beirutDate(WED), -7), t.key).toBe(true);
    expect(trip('MAYA_RIDE').passengers).toEqual(['maya.khoury']);
    expect(trip('MAYA_RIDE').driver).not.toBe('karim.haddad');
  });

  it('keeps every trip inside the database rules: promise, window, no overlap, route ends', () => {
    for (const t of plan.trips) {
      expect(Date.parse(t.windowEndAt)).toBeGreaterThan(Date.parse(t.departureAt));
      if (t.direction === 'to_campus') {
        expect(t.latestArrivalAt, t.key).not.toBeNull();
        expect(Date.parse(t.plannedArrivalAt)).toBeLessThanOrEqual(
          Date.parse(t.latestArrivalAt ?? ''),
        );
        expect(t.line[0]).toEqual([t.start.lon, t.start.lat]);
        expect(t.line.at(-1)).toEqual(CAMPUS_POINTS[t.campus]);
      } else {
        expect(t.latestArrivalAt).toBeNull();
        expect(t.line[0]).toEqual(CAMPUS_POINTS[t.campus]);
        expect(t.line.at(-1)).toEqual([t.start.lon, t.start.lat]);
      }
      expect(t.distanceM).toBeGreaterThan(0);
      expect(t.durationS).toBeGreaterThan(0);
    }
    const live = plan.trips.filter((t) => t.status === 'scheduled');
    for (const a of live) {
      for (const b of live) {
        if (a === b || a.driver !== b.driver) continue;
        const apart = a.windowEndAt <= b.departureAt || b.windowEndAt <= a.departureAt;
        expect(apart, `${a.key} and ${b.key} overlap`).toBe(true);
      }
    }
  });

  it('keeps every upcoming trip inside the 7-day horizon, whatever the hour of the reset (03 §4.2)', () => {
    // A seeded trip is one its driver could have published by the reset: a one-off departs at most 7 days
    // (trip.publish_horizon, Beirut days) after it. The 30-minute lead is a publish-time rule: Karim's trip
    // today was published before the reset. Three weeks (a winter one and the weeks before each Beirut clock
    // change), every hour at :00, :17 and :58, and the minutes around FIND01's 07:25 on a Monday.
    const wall = (iso: string): string => `${beirutClock(iso).date} ${beirutClock(iso).time}`;
    const instants: Date[] = [];
    for (const start of ['2026-11-29T20:00:00Z', '2027-03-21T20:00:00Z', '2026-10-18T19:00:00Z']) {
      for (let h = 0; h < 7 * 24 + 6; h += 1) {
        for (const m of [0, 17, 58])
          instants.push(new Date(Date.parse(start) + (h * 60 + m) * 60_000));
      }
    }
    for (const iso of ['2026-11-30T05:24:00Z', '2026-11-30T05:24:59Z', '2026-11-30T05:25:00Z']) {
      instants.push(new Date(iso));
    }
    const wrong: string[] = [];
    for (const now of instants) {
      const p = demoPlan(now);
      const live = p.trips.filter((t) => t.status === 'scheduled');
      const horizon = `${addDays(beirutDate(now), 7)} ${beirutClock(now.toISOString()).time}`;
      for (const t of live) {
        if (Date.parse(t.departureAt) <= now.getTime() || wall(t.departureAt) > horizon) {
          wrong.push(`${t.key} at ${now.toISOString()}`);
        }
        for (const o of live) {
          if (
            o !== t &&
            o.driver === t.driver &&
            t.departureAt < o.windowEndAt &&
            o.departureAt < t.windowEndAt
          ) {
            wrong.push(`${t.key} meets ${o.key} at ${now.toISOString()}`);
          }
        }
      }
      const find = beirutClock(p.trips.find((t) => t.key === 'FIND01')?.departureAt ?? '');
      if (find.weekday !== 1 || find.time !== '07:25')
        wrong.push(`FIND01 off Monday at ${now.toISOString()}`);
    }
    expect({ count: wrong.length, first: wrong.slice(0, 3) }).toEqual({ count: 0, first: [] });
    // About 1,600 plans: about 2 s alone, more on a busy PC, so its own bound instead of the 5 s default.
  }, 30_000);

  it('gives Karim no Monday trip but today’s, for a reset on every day of the weeks around the Christmas break (DS-02)', () => {
    // The nightly of 21 Dec 2026 (a Monday) failed because today's trip, which departs minutes after the reset, is a
    // Monday trip on a Monday: every day from Mon 14 Dec to Sun 10 Jan, at 06:00 and 21:00 in Beirut (UTC+2), with
    // 24 Dec to 3 Jan between. T1, T2 and the series skip Mondays by themselves.
    const wrong: string[] = [];
    const days = new Set<number>();
    for (
      let day = Date.parse('2026-12-14T00:00:00Z');
      day <= Date.parse('2027-01-10T00:00:00Z');
      day += 86_400_000
    ) {
      for (const hour of ['04:00', '19:00']) {
        const now = new Date(`${new Date(day).toISOString().slice(0, 10)}T${hour}:00Z`);
        const weekday = beirutClock(now.toISOString()).weekday;
        days.add(weekday);
        const mondays = demoPlan(now).trips.filter(
          (t) =>
            t.driver === 'karim.haddad' &&
            t.status === 'scheduled' &&
            t.direction === 'to_campus' &&
            beirutClock(t.departureAt).weekday === 1,
        );
        const keys = mondays.map((t) => t.key).join(',');
        if (keys !== (weekday === 1 ? 'TODAY' : '')) wrong.push(`${now.toISOString()}: [${keys}]`);
      }
    }
    expect([...days].sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(wrong).toEqual([]);
  });

  it('holds a holiday row for every day of the break, 24 Dec 2026 to 3 Jan 2027, that the series job skips (03 §3.2)', () => {
    const seed = referenceRowsSql();
    for (
      let day = Date.parse('2026-12-24T00:00:00Z');
      day <= Date.parse('2027-01-03T00:00:00Z');
      day += 86_400_000
    ) {
      const date = new Date(day).toISOString().slice(0, 10);
      expect(seed, date).toContain(`('${date}', null,`);
    }
  });

  it('uses the campus points of the reference seed', () => {
    const seed = referenceRowsSql();
    for (const [code, [lon, lat]] of Object.entries(CAMPUS_POINTS)) {
      // The first point after the campus's code is its reference point (the outline is a POLYGON).
      const row = seed.slice(seed.indexOf(`('${code}',`));
      expect(row.match(/POINT\(([\d.]+) ([\d.]+)\)/)?.slice(1, 3), code).toEqual([
        String(lon),
        String(lat),
      ]);
    }
  });
});

describe('the common spots (05 M17; design 02 §6.2.2, §14.1: public places, never a home)', () => {
  const places = demoPlaces();
  const KINDS = ['landmark', 'highway_exit', 'meeting_point'];
  const DISTRICTS = [
    'Beirut',
    'Metn',
    'Kesrouan',
    'Baabda',
    'Koura',
    'Tripoli',
    'Saida',
    'Zahle',
    'Other',
  ];

  it('is one place for every named point of the demo layer, at the point', () => {
    const demo = JSON.parse(read('supabase/seed/demo.json')) as {
      points: Record<string, unknown>;
    };
    // The reference places beyond the demo layer carry their own points (supabase/seed/demo-places.json).
    const reference = new Set(
      (
        JSON.parse(read('supabase/seed/demo-places.json')) as { places: { name: string }[] }
      ).places.map((p) => p.name),
    );
    const layer = places.filter((p) => !reference.has(p.name));
    expect(layer.map((p) => p.name).sort()).toEqual(Object.keys(demo.points).sort());
    for (const place of layer) {
      expect(place.point, place.name).toEqual(pointNamed(place.name));
    }
    expect(new Set(places.map((p) => p.name)).size).toBe(places.length);
  });

  it('gives each place a kind, a locality and a district the table accepts, never a campus gate', () => {
    for (const place of places) {
      expect(KINDS, place.name).toContain(place.kind);
      expect(DISTRICTS, place.name).toContain(place.district);
      expect(place.locality.length, place.name).toBeGreaterThan(0);
      expect(place.locality.length, place.name).toBeLessThanOrEqual(120);
      expect(place.name.length, place.name).toBeLessThanOrEqual(120);
    }
  });

  it('keeps the exits as exits and the fixed id of each place the same on every run', () => {
    expect(places.find((p) => p.name === 'Kaslik exit')?.kind).toBe('highway_exit');
    expect(places.find((p) => p.name === 'Dbayeh exit')?.kind).toBe('highway_exit');
    const ids = places.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids)
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u);
    expect(demoPlaces().map((p) => p.id)).toEqual(ids);
  });

  it('loads them without an overwrite or a duplicate: a place that is there (by id or by name) is kept as it is', () => {
    const sql = placesSql();
    expect(sql).toContain('insert into public.places');
    expect(sql).toContain('on conflict (id) do nothing');
    expect(sql).toContain('where not exists (select 1 from public.places');
    expect(sql).not.toMatch(/\bupdate\b|\bdelete\b|\btruncate\b/iu);
    // The same bytes whatever the reset instant: a reference row, not a dated one.
    expect(demoSql(WED)).toContain(sql);
    expect(demoSql(new Date('2026-12-15T08:00:00.000Z'))).toContain(sql);
  });

  it('holds no e-mail address, no phone number and no private address', () => {
    const sql = placesSql();
    expect(emailsOutsideTest(sql)).toEqual([]);
    expect(sql).not.toMatch(/\+?\d[\d ]{8,}\d/u);
  });
});

describe('the SQL', () => {
  it('refuses any database that already holds an account, and loads in one transaction', () => {
    const body = demoSql(WED);
    expect(body.indexOf('if exists (select 1 from auth.users)')).toBeGreaterThan(-1);
    expect(body.indexOf('if exists (select 1 from auth.users)')).toBeLessThan(
      body.indexOf('insert into'),
    );
    const script = demoScript(WED);
    expect(script.startsWith('begin;\n')).toBe(true);
    expect(script.endsWith('commit;\n')).toBe(true);
  });

  it('writes every member and no refused persona', () => {
    const body = demoSql(WED);
    for (const m of plan.members) expect(body).toContain(`'${m.sub}'`);
    expect(body).not.toContain('5b000000-0000-4000-8000-000000000043');
    expect(body).not.toContain('usj.edu');
  });
});

describe('the PII scan over the generated seed (02 §14.2, 08 §22.3)', () => {
  // The generated SQL never enters git, so the pre-commit and branch gitleaks runs never see it: the scan
  // runs gitleaks' own rules (security/gitleaks.toml) over it here, as if it sat in supabase/seed/. The
  // planted value is assembled from pieces, so this file holds nothing the rules match.
  const j = (...parts: string[]): string => parts.join('');
  let root = '';
  let findings: { RuleID: string; File: string }[] = [];
  const config = fileURLToPath(new URL('../../security/gitleaks.toml', import.meta.url));

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'cousj-seed-pii-'));
    mkdirSync(join(root, 'supabase', 'seed'), { recursive: true });
    writeFileSync(join(root, 'supabase', 'seed', 'demo.sql'), demoScript(WED));
    writeFileSync(
      join(root, 'supabase', 'seed', 'planted.sql'),
      `-- ${j('03 ', '123 456')}
`,
    );
    const report = join(root, 'report.json');
    try {
      execFileSync(
        'gitleaks',
        [
          'dir',
          root,
          '--config',
          config,
          '--no-banner',
          '--report-format',
          'json',
          '--report-path',
          report,
        ],
        { stdio: 'ignore' },
      );
    } catch {
      // gitleaks exits 1 when it finds leaks; the report is still written.
    }
    findings = JSON.parse(readFileSync(report, 'utf8')) as typeof findings;
  }, 60_000);

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('finds nothing in the generated seed, and the planted number (the scan works)', () => {
    const files = findings.map((f) => basename(f.File));
    expect(files).toContain('planted.sql');
    expect(files).not.toContain('demo.sql');
  });

  it('keeps every e-mail of the generated seed on a .test domain', () => {
    expect(emailsOutsideTest(`mail ${j('maya@', 'gmail.com')}, x@demo.usj.test`)).toEqual([
      j('maya@', 'gmail.com'),
    ]);
    expect(emailsOutsideTest(demoScript(WED))).toEqual([]);
  });
});

describe('the seed on staging (the realm of the host, no transaction of its own)', () => {
  const STAGING = 'https://idp.cousj-staging.duckdns.org/realms/usj-dev';
  const LOCAL = 'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev';

  it('names the realm it is given on every identity, and the local one by default', () => {
    const staged = demoSql(WED, STAGING);
    expect(staged).toContain(`'${STAGING}'`);
    expect(staged).not.toContain('sslip.io');
    expect(staged.match(new RegExp(STAGING, 'g'))?.length).toBeGreaterThanOrEqual(2);
    expect(demoSql(WED)).toBe(demoSql(WED, LOCAL));
    expect(demoPlan(WED, STAGING).issuer).toBe(STAGING);
  });

  it('differs from the local seed only by the realm', () => {
    expect(demoSql(WED, STAGING).replaceAll(STAGING, LOCAL)).toBe(demoSql(WED));
  });

  it('refuses an issuer that is not a realm URL', () => {
    for (const bad of [
      '',
      'idp.example.test/realms/usj-dev',
      "https://x.test/realms/a'b",
      'https://x.test/realms/',
      'https://x.test/other/usj-dev',
      'ftp://x.test/realms/usj-dev',
      'https://x.test/realms/usj-dev;drop',
    ]) {
      expect(() => demoPlan(WED, bad), bad).toThrow(/issuer/);
    }
  });

  it('reads --now, --issuer and --no-transaction, and nothing else', () => {
    const parsed = parseArgs([
      '--now',
      '2026-12-22T15:00:00Z',
      '--issuer',
      STAGING,
      '--no-transaction',
    ]);
    expect(parsed.now.toISOString()).toBe('2026-12-22T15:00:00.000Z');
    expect(parsed.issuer).toBe(STAGING);
    expect(parsed.bare).toBe(true);
    expect(parseArgs([]).bare).toBe(false);
    expect(parseArgs([]).issuer).toBe(LOCAL);
    expect(() => parseArgs(['--now', 'later'])).toThrow(/--now/);
    expect(() => parseArgs(['--now'])).toThrow(/--now/);
    expect(() => parseArgs(['--issuer', 'x'])).toThrow(/--issuer/);
    expect(() => parseArgs(['--target', 'staging'])).toThrow(/unknown argument/);
  });

  it('prints the script with or without its own begin and commit', () => {
    const run = (...args: string[]): string =>
      execFileSync(
        process.execPath,
        [fileURLToPath(new URL('./seed.ts', import.meta.url)), '--now', WED.toISOString(), ...args],
        {
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        },
      );
    const whole = run();
    const bare = run('--no-transaction', '--issuer', STAGING);
    expect(whole.startsWith('begin;\n')).toBe(true);
    expect(whole.trimEnd().endsWith('commit;')).toBe(true);
    expect(bare.startsWith('-- The CoUSJ demo seed')).toBe(true);
    expect(bare).not.toMatch(/^(begin|commit);$/m);
    expect(bare).toBe(demoSql(WED, STAGING));
  });
});

describe("today's trip and the live demo (DS-07; the reset runs 10 to 15 minutes before the demo)", () => {
  const now = new Date('2026-12-29T09:00:00Z');
  const todayOf = (options?: { todayInS: number }) => {
    const trip = demoPlan(now, undefined, options).trips.find((t) => t.key === 'TODAY');
    if (trip === undefined) throw new Error('no TODAY trip');
    return { ...trip, departsAfterS: (Date.parse(trip.departureAt) - now.getTime()) / 1000 };
  };

  it('has left by any demo start, so an arrival is never refused', () => {
    expect(todayOf().departsAfterS).toBeLessThanOrEqual(10 * 60);
  });

  it('still warns of an early arrival when a demo started 15 minutes after the reset arrives (at 3:55 in)', () => {
    const { departsAfterS, durationS } = todayOf();
    // 03 §3.9 and the settings' defaults: max(300 s, half the leg).
    expect(departsAfterS + Math.max(300, 0.5 * durationS)).toBeGreaterThan(15 * 60 + 235);
  });

  it('keeps its promise when started then on the slowest estimate, 37 min (demo script §8.1 (3))', () => {
    const { departureAt, latestArrivalAt } = todayOf();
    const startedS = now.getTime() / 1000 + 15 * 60 + 185;
    expect(Date.parse(latestArrivalAt ?? departureAt) / 1000).toBeGreaterThan(startedS + 37 * 60);
  });

  it('takes another departure for the phone flows, which run right after the reset', () => {
    expect(todayOf({ todayInS: 220 }).departsAfterS).toBe(220);
  });
});
