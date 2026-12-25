// B101 part 2: the live-location load plants fictitious live sessions on the LOCAL database (tools/load/live.ts):
// a started trip, three confirmed seats and the trip's active session, per driver, as the int test of the live
// topic does, and removes them again. The pure parts are tested here: the split of members into sessions and the SQL.
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import type { Ids, LiveDeps, Session } from './live.ts';
import {
  FLAG_ON_SQL,
  assertFreshFile,
  assertLocalDocker,
  LOCAL_CONTAINER,
  allocate,
  parseLiveArgs,
  plant,
  plantSql,
  psqlArgs,
  restoredFlag,
  undo,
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
  it('takes 1 and 40 sessions, and reads the number as typed: no 1e1, 0x5, sign, space or empty value', () => {
    const base = ['plant', '--tokens', 'x', '--out', 'y', '--sessions'];
    expect(parseLiveArgs([...base, '1']).sessions).toBe(1);
    expect(parseLiveArgs([...base, '40']).sessions).toBe(40);
    for (const bad of ['41', '1e1', '0x5', ' 5', '+5', '05x', '', '2.5']) {
      expect(() => parseLiveArgs([...base, bad]), bad).toThrow(/sessions/);
    }
    expect(() => parseLiveArgs(base)).toThrow(/sessions/);
  });
});

describe('the database call', () => {
  it('goes to the local stack container on the default Docker context, as the database owner', () => {
    expect(psqlArgs()).toEqual([
      '--context',
      'default',
      'exec',
      '-i',
      'supabase_db_cousj',
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
    ]);
  });
});

describe('plant and undo, with the database and the files replaced', () => {
  const TOKEN = (sub: string): string =>
    `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
  const rows = [
    ...Array.from({ length: 2 }, (_, i) => ({ user: `d${String(i)}`, token: TOKEN(U(i + 1)) })),
    ...Array.from({ length: 6 }, (_, i) => ({ user: `r${String(i)}`, token: TOKEN(U(100 + i)) })),
  ];
  const harness = (files: Record<string, string> = {}, flag = 'false') => {
    const events: string[] = [];
    const scripts: string[] = [];
    const written: Record<string, string> = {};
    let n = 0;
    const deps: LiveDeps = {
      env: {},
      psql: (script) => {
        events.push('psql');
        scripts.push(script);
        return script.startsWith('select') ? flag : '';
      },
      readText: (path) => {
        if (path === 'supabase/seed/demo.json') return JSON.stringify({ drivers: ['d0', 'd1'] });
        const text = files[path];
        if (text === undefined) throw new Error(`no such file ${path}`);
        return text;
      },
      writePrivate: (path, text) => {
        events.push('write');
        written[path] = text;
      },
      exists: (path) => path in files,
      uuid: () => U(800 + n++),
      out: () => undefined,
    };
    return { deps, events, scripts, written };
  };
  const plantArgs = {
    command: 'plant',
    tokens: '/tmp/t.json',
    live: '/tmp/l.json',
    sessions: 7,
  } as const;

  it('writes the sessions file before it touches the database, in one transaction, with the old flag saved', () => {
    const { deps, events, scripts, written } = harness(
      { '/tmp/t.json': JSON.stringify(rows) },
      'false',
    );
    plant(plantArgs, deps);
    expect(events).toEqual(['psql', 'write', 'psql']);
    expect(scripts[0]).toContain("key = 'features.live_location'");
    expect(scripts[1]?.startsWith('begin;\n')).toBe(true);
    expect(scripts[1]?.endsWith('commit;\n')).toBe(true);
    expect(scripts[1]).toContain(FLAG_ON_SQL);
    const file = JSON.parse(written['/tmp/l.json'] ?? '{}') as {
      flag: string;
      sessions: { driver: string; riders: string[] }[];
    };
    expect(file.flag).toBe('false');
    expect(file.sessions).toHaveLength(2);
    expect(file.sessions[0]).toMatchObject({ driver: 'd0', riders: ['r0', 'r1', 'r2'] });
    // the account ids are the `sub` of each token, not the names
    expect(scripts[1]).toContain(U(1));
    expect(scripts[1]).toContain(U(100));
  });

  it('refuses a sessions file inside the repository, one that exists, and another Docker, all before any call', () => {
    const inside = harness({ '/tmp/t.json': JSON.stringify(rows) });
    expect(() => {
      plant({ ...plantArgs, live: `${repoRoot}l.json` }, inside.deps);
    }).toThrow(/outside the repository/);
    const existing = harness({ '/tmp/t.json': JSON.stringify(rows), '/tmp/l.json': '{}' });
    expect(() => {
      plant(plantArgs, existing.deps);
    }).toThrow(/already exists/);
    const remote = harness({ '/tmp/t.json': JSON.stringify(rows) });
    remote.deps.env = { DOCKER_HOST: 'tcp://10.0.0.5:2375' };
    expect(() => {
      plant(plantArgs, remote.deps);
    }).toThrow(/local Docker/);
    for (const h of [inside, existing, remote]) expect(h.events).toEqual([]);
  });

  it('undoes what the file names and puts the flag back, in one transaction', () => {
    const file = JSON.stringify({
      flag: 'false',
      sessions: [{ session: U(901), trip: U(900), driver: 'd0', riders: [] }],
    });
    const { deps, scripts } = harness({ '/tmp/l.json': file });
    undo({ command: 'undo', tokens: '', live: '/tmp/l.json', sessions: 7 }, deps);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toContain(`delete from public.trips where id in ('${U(900)}')`);
    expect(scripts[0]).toContain(
      "update public.app_settings set value = 'false'::jsonb where key = 'features.live_location';",
    );
    expect(scripts[0]?.endsWith('commit;\n')).toBe(true);
  });

  it('refuses to undo with a flag value it does not know, or another Docker, before any call', () => {
    const odd = JSON.stringify({
      flag: "true'; --",
      sessions: [{ session: U(901), trip: U(900) }],
    });
    const a = harness({ '/tmp/l.json': odd });
    expect(() => {
      undo({ command: 'undo', tokens: '', live: '/tmp/l.json', sessions: 7 }, a.deps);
    }).toThrow(/flag/);
    const b = harness({ '/tmp/l.json': odd.replace("true'; --", 'true') });
    b.deps.env = { DOCKER_CONTEXT: 'remote' };
    expect(() => {
      undo({ command: 'undo', tokens: '', live: '/tmp/l.json', sessions: 7 }, b.deps);
    }).toThrow(/local Docker/);
    expect(a.events).toEqual([]);
    expect(b.events).toEqual([]);
  });
  it('refuses a token whose account id is not a uuid, as driver or as rider, before any write', () => {
    const bad = "x'; drop table public.trips; --";
    for (const index of [0, 2]) {
      const odd = rows.map((r, i) => (i === index ? { ...r, token: TOKEN(bad) } : r));
      const { deps, events } = harness({ '/tmp/t.json': JSON.stringify(odd) });
      expect(() => {
        plant(plantArgs, deps);
      }).toThrow(/uuid/);
      expect(events).not.toContain('write');
    }
  });

  it('refuses a flag value that undo could not put back, before it plants anything', () => {
    for (const odd of ['', 'null']) {
      const { deps, events } = harness({ '/tmp/t.json': JSON.stringify(rows) }, odd);
      expect(() => {
        plant(plantArgs, deps);
      }).toThrow(/flag/);
      expect(events).toEqual(['psql']);
    }
  });

  it('plant then undo: the same ids are deleted that were planted, and the old flag comes back', () => {
    const first = harness({ '/tmp/t.json': JSON.stringify(rows) }, 'true');
    plant(plantArgs, first.deps);
    const file = first.written['/tmp/l.json'] ?? '';
    const planted = JSON.parse(file) as {
      flag: string;
      sessions: { session: string; trip: string }[];
    };
    expect(planted.flag).toBe('true');
    const second = harness({ '/tmp/l.json': file });
    undo({ command: 'undo', tokens: '', live: '/tmp/l.json', sessions: 7 }, second.deps);
    const sql = second.scripts[0] ?? '';
    expect(sql.startsWith('begin;\n')).toBe(true);
    expect(sql).toContain("set value = 'true'::jsonb");
    for (const { session, trip } of planted.sessions) {
      // the planted script has this trip as a trip row and this session as a live session row
      expect(first.scripts[1]).toContain(`'${trip}'`);
      expect(first.scripts[1]).toContain(`values ('${session}', '${trip}'`);
      expect(sql).toContain(`delete from public.trips where id in (`);
      expect(sql).toContain(`'${trip}'`);
      expect(sql).toContain(`'live:${session}'`);
    }
  });

  it('refuses an undo file that names a trip or a session that is not a uuid, before any call', () => {
    for (const entry of [
      { session: U(901), trip: "x'; --" },
      { session: "x'; --", trip: U(900) },
    ]) {
      const { deps, events } = harness({
        '/tmp/l.json': JSON.stringify({ flag: 'true', sessions: [entry] }),
      });
      expect(() => {
        undo({ command: 'undo', tokens: '', live: '/tmp/l.json', sessions: 7 }, deps);
      }).toThrow(/uuid/);
      expect(events).toEqual([]);
    }
  });

  it('tells the person to delete the sessions file once undone', () => {
    const out: string[] = [];
    const { deps } = harness({
      '/tmp/l.json': JSON.stringify({
        flag: 'true',
        sessions: [{ session: U(901), trip: U(900), driver: 'd0', riders: [] }],
      }),
    });
    deps.out = (text) => out.push(text);
    undo({ command: 'undo', tokens: '', live: '/tmp/l.json', sessions: 7 }, deps);
    expect(out.join('')).toMatch(/delete the sessions file/);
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
  it('plants exactly this text: the trip, the three seats, the started trip, the session, the flag on', () => {
    const sql = plantSql(s, { trip: U(900), session: U(901), bookings: [U(902), U(903), U(904)] });
    expect(FLAG_ON_SQL).toBe(
      "update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';\n",
    );
    expect(sql)
      .toBe(`insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, window_end_at, seats_total)
select '${U(900)}', d.day, '${U(1)}', c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
  (d.day + time '06:00') at time zone 'Asia/Beirut', (d.day + time '06:40') at time zone 'Asia/Beirut',
  (d.day + time '07:10') at time zone 'Asia/Beirut', 3
from public.campuses as c, (select (now() at time zone 'Asia/Beirut')::date + 12 as day) as d where c.code = 'CST';
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select s.id::uuid, t.id, s.rider::uuid, t.driver_id, 'confirmed', 'Kaslik', t.departure_at, t.window_end_at, 1
from (values ('${U(902)}', '${U(100)}'), ('${U(903)}', '${U(101)}'), ('${U(904)}', '${U(102)}')) as s (id, rider), public.trips as t where t.id = '${U(900)}';
update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now() where id = '${U(900)}';
insert into public.live_sessions (id, trip_id, driver_id, consent_version, started_at, expires_at)
values ('${U(901)}', '${U(900)}', '${U(1)}', 'live_location@v2', now(), now() + interval '3 hours');
`);
  });
  it('lets no id into SQL unchecked: a trip, session, driver, rider or booking that is not a uuid is refused', () => {
    const ok: Ids = { trip: U(900), session: U(901), bookings: [U(902), U(903), U(904)] };
    const bad = "x'; drop table public.trips; --";
    expect(() => plantSql(s, { ...ok, trip: bad })).toThrow(/uuid/);
    expect(() => plantSql(s, { ...ok, session: bad })).toThrow(/uuid/);
    expect(() => plantSql(s, { ...ok, bookings: [bad, U(903), U(904)] })).toThrow(/uuid/);
    expect(() => plantSql({ ...s, driver: { ...s.driver, id: bad } }, ok)).toThrow(/uuid/);
    expect(() =>
      plantSql(
        { ...s, riders: [{ ...(s.riders[0] as object), id: bad } as never, ...s.riders.slice(1)] },
        ok,
      ),
    ).toThrow(/uuid/);
    expect(() => undoSql([{ trip: bad, session: U(901) }])).toThrow(/uuid/);
    expect(() => undoSql([{ trip: U(900), session: bad }])).toThrow(/uuid/);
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
