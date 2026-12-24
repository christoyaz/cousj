// B101 part 2: the live-location load plants fictitious live sessions on the LOCAL database (tools/load/live.ts):
// a started trip, three confirmed seats and the trip's active session, per driver, as the int test of the live
// topic does, and removes them again. The pure parts are tested here: the split of members into sessions and the SQL.
import { describe, expect, it } from 'vitest';
import type { Session } from './live.ts';
import {
  FLAG_ON_SQL,
  assertFreshFile,
  assertLocalDocker,
  LOCAL_CONTAINER,
  allocate,
  parseLiveArgs,
  restoredFlag,
  plantSql,
  undoSql,
  uuidOf,
} from './live.ts';

const U = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const members = (drivers: number, riders: number) => [
  ...Array.from({ length: drivers }, (_, i) => ({
    user: `d${String(i)}`,
    id: U(i + 1),
    driver: true,
  })),
  ...Array.from({ length: riders }, (_, i) => ({
    user: `r${String(i)}`,
    id: U(100 + i),
    driver: false,
  })),
];

describe('allocate', () => {
  it('gives each session one driver and three different riders, none used twice', () => {
    const sessions = allocate(members(10, 21), 7);
    expect(sessions).toHaveLength(7);
    const ids = sessions.flatMap((s) => [s.driver, ...s.riders]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of sessions) expect(s.riders).toHaveLength(3);
  });
  it('makes as many sessions as the members allow, never more than asked, and refuses none', () => {
    expect(allocate(members(10, 8), 7)).toHaveLength(2);
    expect(allocate(members(2, 30), 7)).toHaveLength(2);
    expect(allocate(members(3, 9), 1)).toHaveLength(1);
    expect(() => allocate(members(0, 9), 1)).toThrow(/no session/);
  });
});

describe('parseLiveArgs', () => {
  it('reads plant and undo with their files', () => {
    expect(parseLiveArgs(['plant', '--tokens', '/tmp/t.json', '--out', '/tmp/l.json'])).toEqual({
      command: 'plant',
      tokens: '/tmp/t.json',
      live: '/tmp/l.json',
      sessions: 7,
    });
    expect(parseLiveArgs(['undo', '--live', '/tmp/l.json'])).toMatchObject({ command: 'undo' });
  });
  it('refuses a missing file, an unknown command and a silly number of sessions', () => {
    expect(() => parseLiveArgs(['plant', '--out', 'x'])).toThrow(/--tokens/);
    expect(() => parseLiveArgs(['plant', '--tokens', 'x'])).toThrow(/--out/);
    expect(() => parseLiveArgs(['undo'])).toThrow(/--live/);
    expect(() => parseLiveArgs(['nuke'])).toThrow(/command/);
    expect(() =>
      parseLiveArgs(['plant', '--tokens', 'x', '--out', 'y', '--sessions', '0']),
    ).toThrow(/sessions/);
  });
});

describe('the SQL', () => {
  const s = allocate(members(2, 6), 1)[0] as Session;
  it('names the local database container, and nothing else', () => {
    expect(LOCAL_CONTAINER).toBe('supabase_db_cousj');
  });
  it('plants the trip, the seats and the session, and turns the live flag on', () => {
    const sql = plantSql(s, { trip: U(900), session: U(901), bookings: [U(902), U(903), U(904)] });
    expect(sql).toContain('insert into public.trips');
    expect(sql.match(/insert into public\.bookings/g)).toHaveLength(1);
    expect(sql).toContain('insert into public.live_sessions');
    expect(sql).toContain(U(901));
    expect(sql).toContain("'confirmed'");
    expect(FLAG_ON_SQL).toContain("key = 'features.live_location'");
  });
  it('removes exactly what it planted: the whole text, nothing wider (review M3)', () => {
    expect(undoSql([{ trip: U(900), session: U(901) }])).toBe(
      `delete from realtime.messages where topic in ('live:${U(901)}', 'trip:${U(900)}');\n` +
        `delete from public.live_sessions where id in ('${U(901)}');\n` +
        `delete from public.bookings where trip_id in ('${U(900)}');\n` +
        `delete from public.trips where id in ('${U(900)}');\n`,
    );
    expect(
      undoSql([
        { trip: U(900), session: U(901) },
        { trip: U(902), session: U(903) },
      ]),
    ).toContain(`where id in ('${U(900)}', '${U(902)}');`);
  });
  it('refuses to plant over an existing sessions file, which would lose the first undo (review L4)', () => {
    expect(() => {
      assertFreshFile('/tmp/l.json', () => true);
    }).toThrow(/already exists/);
    expect(() => {
      assertFreshFile('/tmp/l.json', () => false);
    }).not.toThrow();
  });
  it('refuses a Docker that is not the local daemon (review L5)', () => {
    expect(() => {
      assertLocalDocker({ DOCKER_HOST: 'tcp://10.0.0.5:2375' });
    }).toThrow(/local Docker/);
    expect(() => {
      assertLocalDocker({ DOCKER_CONTEXT: 'remote' });
    }).toThrow(/local Docker/);
    expect(() => {
      assertLocalDocker({});
    }).not.toThrow();
  });
  it('removes what it planted by id, and sends its removal through the same container', () => {
    const sql = undoSql([{ trip: U(900), session: U(901) }]);
    expect(sql).toContain(`delete from public.live_sessions where id in ('${U(901)}')`);
    expect(sql).toContain(`delete from public.trips where id in ('${U(900)}')`);
    expect(sql).toContain(`topic in ('live:${U(901)}', 'trip:${U(900)}')`);
  });
  it('also removes the roster rows the seats leave on the trip topics, and refuses nothing to remove', () => {
    const sql = undoSql([{ trip: U(900), session: U(901) }]);
    expect(sql).toContain(`'trip:${U(900)}'`);
    expect(() => undoSql([])).toThrow(/nothing/);
  });
  it('restores only a flag value it knows, and refuses any other', () => {
    expect(restoredFlag('true')).toBe('true');
    expect(restoredFlag('false')).toBe('false');
    for (const odd of ['', 'null', "true'; --", 'TRUE'])
      expect(() => restoredFlag(odd)).toThrow(/flag/);
  });
  it('accepts a uuid and nothing else into SQL', () => {
    expect(uuidOf(U(5))).toBe(U(5));
    for (const bad of ["x'; drop table trips; --", '', U(5) + ' ', 'not-a-uuid']) {
      expect(() => uuidOf(bad)).toThrow(/uuid/);
    }
  });
});
