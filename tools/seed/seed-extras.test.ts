// B23 part 2 (design 02 §14.4 "Matching", "Trip day", "Notifications"): the passenger pins, the invites, T0's trip
// day and the inbox rows. The demo scenes' own rows stay as they are. Fictitious people only.
import { describe, expect, it } from 'vitest';
import { beirutClock, demoPlan, demoSql, nearestKm } from './seed.ts';
import { extrasPlan, extrasSql } from './seed-extras.ts';
import { ridesPlan } from './seed-rides.ts';

// Wed 2 Dec 2026, 10:00 in Beirut (UTC+2 in winter).
const WED = new Date('2026-12-02T08:00:00.000Z');
const plan = demoPlan(WED);
const extras = extrasPlan(plan, WED);
const rides = ridesPlan(plan, WED);
const DEMO_FACING = [
  'karim.haddad',
  'maya.khoury',
  'jad.tannous',
  'rana.nassar',
  'elie.karam',
  'ziad.hayek',
  'tarek.daher',
  'lea.azar',
  'yara.rizk',
];

describe('passenger pins', () => {
  it('are 8: 6 open, 1 matched, 1 expired, over at least 3 campuses', () => {
    expect(extras.pins.map((p) => p.status).sort()).toEqual([
      'expired',
      'matched',
      'open',
      'open',
      'open',
      'open',
      'open',
      'open',
    ]);
    expect(new Set(extras.pins.map((p) => p.campus)).size).toBeGreaterThanOrEqual(3);
  });

  it('are ahead of the reset when open, behind it when expired, and never past their own time', () => {
    for (const p of extras.pins) {
      expect(Date.parse(p.expiresAt), p.passenger).toBeLessThan(Date.parse(p.neededAt));
      if (p.status === 'open') expect(Date.parse(p.expiresAt)).toBeGreaterThan(WED.getTime());
      if (p.status === 'expired') expect(Date.parse(p.neededAt)).toBeLessThan(WED.getTime());
      expect(beirutClock(p.neededAt)).toMatchObject({ date: p.date, time: p.time });
    }
  });

  it('give Rana her Wednesday 17:30 pin from CST, the next one ahead', () => {
    const rana = extras.pins.filter((p) => p.passenger === 'rana.nassar');
    expect(rana).toHaveLength(1);
    expect(rana[0]).toMatchObject({ campus: 'CST', direction: 'from_campus', time: '17:30' });
    expect(beirutClock(rana[0]?.neededAt ?? '').weekday).toBe(3);
  });

  it('rolls Rana’s Wednesday on once 17:30 has passed', () => {
    const late = new Date('2026-12-02T16:00:00.000Z'); // Wed 18:00 in Beirut
    const pin = extrasPlan(demoPlan(late), late).pins.find((p) => p.passenger === 'rana.nassar');
    expect(pin?.date).toBe('2026-12-09');
  });
});

describe('invites', () => {
  it('are 4, pending, each on a matching open pin of the trip’s own day, campus and direction', () => {
    expect(extras.invites).toHaveLength(4);
    for (const i of extras.invites) {
      const t = plan.trips.find((x) => x.key === i.trip);
      const pin = extras.pins.find((p) => p.passenger === i.passenger);
      expect(pin, i.passenger).toMatchObject({
        status: 'open',
        campus: t?.campus,
        direction: t?.direction,
        date: t?.occurrenceDate,
      });
      expect(nearestKm(t?.line ?? [], pin?.point ?? [0, 0]), i.trip).toBeLessThan(3);
      expect(Date.parse(i.expiresAt)).toBeGreaterThan(WED.getTime());
      expect(Date.parse(i.expiresAt)).toBeLessThanOrEqual(Date.parse(pin?.expiresAt ?? ''));
    }
  });

  it('leave the scenes alone: no demo-facing driver or passenger, no trip a scene uses', () => {
    for (const i of extras.invites) {
      const driver = plan.trips.find((t) => t.key === i.trip)?.driver ?? '';
      expect(DEMO_FACING).not.toContain(driver);
      expect(DEMO_FACING).not.toContain(i.passenger);
      expect(['T1', 'T2', 'TODAY', 'FIND01', 'U06', 'MAYA_RIDE']).not.toContain(i.trip);
    }
  });

  it('never invite someone who already has a seat or a request for that day', () => {
    const day = (key: string): string =>
      plan.trips.find((t) => t.key === key)?.occurrenceDate ?? '';
    const taken = new Set(
      [...rides.bookings, ...rides.requests].map((r) => `${r.passenger}/${day(r.trip)}`),
    );
    for (const i of extras.invites) expect(taken).not.toContain(`${i.passenger}/${day(i.trip)}`);
  });
});

describe('the requests of 02 §14.4', () => {
  it('are 12, and none of the new ones touches a trip a scene uses', () => {
    expect(rides.requests).toHaveLength(12);
    const added = rides.requests.slice(6);
    for (const r of added) {
      expect(['T1', 'T2', 'TODAY', 'FIND01', 'U06', 'MAYA_RIDE']).not.toContain(r.trip);
      expect(r.driver).not.toBe('karim.haddad');
      expect(DEMO_FACING).not.toContain(r.passenger);
    }
  });
});

describe('the matched pin', () => {
  it('was posted before the seat that matched it was confirmed, whatever the hour of the reset', () => {
    for (const time of ['00:01', '07:20', '08:30', '17:29', '23:57']) {
      const now = new Date(`2026-12-02T${time}:00+02:00`);
      const at = demoPlan(now);
      const pin = extrasPlan(at, now).pins.find((p) => p.status === 'matched');
      const seat = ridesPlan(at, now).bookings.find((b) => b.id === pin?.bookingId);
      // The seat's own request is made eight minutes before it is confirmed.
      expect(Date.parse(pin?.createdAt ?? ''), time).toBeLessThan(
        Date.parse(seat?.confirmedAt ?? '') - 8 * 60_000,
      );
    }
  });
});

describe('the SQL', () => {
  const sql = demoSql(WED);

  it('writes T0’s trip day: the start, one ended live session, the geofence arrival', () => {
    expect(sql).toContain('insert into public.live_sessions');
    expect(sql).toContain("'campus_reached'");
    expect(sql).toContain("'arrived', 'geofence'");
  });

  it('writes the inbox rows itself, never through private.emit, so no push is queued', () => {
    const own = extrasSql(plan, WED);
    expect(own).toContain('insert into public.notifications');
    expect(own).not.toContain('private.emit');
  });

  it('gives every seeded inbox row the departure time, so its second line shows (issue 1418, list I 16)', () => {
    const own = extrasSql(plan, WED);
    const rows = own.split('insert into public.notifications').slice(1);
    expect(rows).toHaveLength(2);
    for (const insert of rows) {
      expect(insert).toContain(
        `'departure_at', to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`,
      );
    }
  });
});

describe('home points', () => {
  it('give Karim and Maya theirs at Kaslik exit, and nobody else one (02 S0-124b)', () => {
    const sql = extrasSql(plan, WED);
    const insert = sql.slice(sql.indexOf('insert into private.home_points'));
    const rows = insert.slice(0, insert.indexOf(') as v'));
    const sub = (name: string) => plan.members.find((m) => m.username === name)?.sub ?? '?';
    expect(rows).toContain(sub('karim.haddad'));
    expect(rows).toContain(sub('maya.khoury'));
    expect(rows.match(/SRID=4326;POINT/gu)).toHaveLength(2);
  });
});
