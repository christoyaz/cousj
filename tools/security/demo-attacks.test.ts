// The attack script's own rules (design 08 §25.7): an attempt counts as refused only for the refusal it expects, its
// control must work (a wrong address is not a refusal), what could not run is not a pass, and nothing but the local
// stack is ever attacked. The server here is a stand-in; the real run is the script itself.
import { describe, expect, it } from 'vitest';
import {
  ATTACKS,
  attackRun,
  report,
  targetProblem,
  type Answer,
  type Ports,
} from './demo-attacks.ts';

const answer = (status: number, extra: Partial<Answer> = {}): Answer => ({
  status,
  code: '',
  hint: '',
  details: '',
  rows: 0,
  ...extra,
});

/** A server that refuses everything it should. `weak` names one thing it lets through or gets wrong. */
function server(weak = ''): { ports: Ports; sql: string[] } {
  const sql: string[] = [];
  const is = (name: string) => weak === name;
  const ports: Ports = {
    signIn: (username) => Promise.resolve({ jwt: username, uid: `uid-${username}` }),
    rest: (method, path, bearer, body) => {
      if (path.startsWith('profiles?')) {
        if (bearer !== null) return Promise.resolve(answer(200, { rows: 1 }));
        return Promise.resolve(is('anon') ? answer(200) : answer(401, { code: '42501' }));
      }
      if (path.startsWith('profile_private?')) {
        if (bearer === 'karim.haddad')
          return Promise.resolve(answer(200, { rows: is('own') ? 0 : 1 }));
        return Promise.resolve(answer(200, { rows: is('cross') ? 1 : 0 }));
      }
      if (path.startsWith('trips?') && method === 'GET')
        return Promise.resolve(answer(200, { rows: 1 }));
      if (method === 'PATCH')
        return Promise.resolve(is('status') ? answer(204) : answer(403, { code: '42501' }));
      if (path.startsWith('ratings?'))
        return Promise.resolve(
          is('rating-row') ? answer(200, { rows: 1 }) : answer(403, { code: '42501' }),
        );
      if (path === 'rpc/get_my_rating_summary')
        return Promise.resolve(is('rating-totals') ? answer(404) : answer(200));
      if (path === 'rpc/submit_rating') {
        if (bearer === 'karim.haddad' && !is('rating-closed')) {
          const details = '{"field":"tags","rule":"allowed"}';
          return Promise.resolve(answer(400, { hint: 'errors.invalid_input', details }));
        }
        return Promise.resolve(
          is('rating-stranger') ? answer(200) : answer(404, { hint: 'errors.not_found' }),
        );
      }
      if (path === 'rpc/admin_stats')
        return Promise.resolve(
          is('stats') ? answer(200) : answer(403, { hint: 'errors.forbidden' }),
        );
      if (path === 'rpc/search_places') {
        if (bearer === null)
          return Promise.resolve(is('places') ? answer(200) : answer(401, { code: '42501' }));
        return Promise.resolve(
          is('places-closed') ? answer(404) : answer(400, { hint: 'errors.invalid_input' }),
        );
      }
      if (path.startsWith('notification_preferences?'))
        return Promise.resolve(
          is('switches') ? answer(200, { rows: 1 }) : answer(403, { code: '42501' }),
        );
      if (path === 'rpc/get_notification_preferences')
        return Promise.resolve(is('switches-closed') ? answer(404) : answer(200));
      if (path === 'user_roles')
        return Promise.resolve(is('role') ? answer(201) : answer(403, { code: '42501' }));
      const sent = (body ?? {}) as Record<string, unknown>;
      if (path === 'rpc/admin_grant_role') {
        // Past the staff check, the server refuses for another reason, or the function is not there at all.
        if (is('grant')) return Promise.resolve(answer(200));
        if (is('grant-self'))
          return Promise.resolve(answer(403, { hint: 'errors.self_action_forbidden' }));
        if (is('grant-gone'))
          return Promise.resolve(answer(404, { code: 'PGRST202', hint: 'Perhaps you meant …' }));
        return Promise.resolve(answer(403, { hint: 'errors.forbidden' }));
      }
      if (path === 'rpc/report_arrival') {
        if (Object.keys(sent['p_evidence'] as object).length === 0)
          return Promise.resolve(answer(404, { hint: 'errors.not_found' }));
        return Promise.resolve(
          is('arrival')
            ? answer(200)
            : answer(400, { hint: 'errors.invalid_input', details: '{"field":"evidence"}' }),
        );
      }
      if (path === 'rpc/create_ride_request') {
        // The server's own refusal of a price; without it the call goes on to look for the trip.
        if (sent['p_expected_price_minor'] === undefined || is('price'))
          return Promise.resolve(answer(404, { hint: 'errors.not_found' }));
        const details = '{"field":"expected_price_minor","rule":"not_available"}';
        return Promise.resolve(answer(400, { hint: 'errors.invalid_input', details }));
      }
      return Promise.resolve(answer(404));
    },
    joins: (jwt) => Promise.resolve(jwt === 'maya.khoury' ? !is('passenger') : is('topic')),
    sql: (text) => {
      sql.push(text);
      if (text.startsWith('select status')) return is('changed') ? 'cancelled' : 'in_progress';
      if (text.startsWith('select count')) return '0';
      return '';
    },
  };
  return { ports, sql };
}

const failed = async (weak: string) =>
  (await attackRun(server(weak).ports)).outcomes
    .filter((outcome) => outcome.verdict === 'NOT REFUSED' || outcome.verdict === 'NOT PROVEN')
    .map((outcome) => `${outcome.id} ${outcome.verdict}`);

describe('security/demo-attacks: the attempts of 08 §25.7', () => {
  it('names all fourteen, the two wallet ones as not built', async () => {
    expect(ATTACKS.map((attack) => attack.id)).toEqual(
      'anon cross status role wallet-replay double-spend topic arrival price rating-row rating-stranger stats places switches'.split(
        ' ',
      ),
    );
    const run = await attackRun(server().ports);
    expect(run.ok).toBe(true);
    expect(run.outcomes.map((outcome) => outcome.verdict)).toEqual([
      'refused',
      'refused',
      'refused',
      'refused',
      'NOT BUILT',
      'NOT BUILT',
      'refused',
      'refused',
      'refused',
      'refused',
      'refused',
      'refused',
      'refused',
      'refused',
    ]);
  });

  it.each([
    ['anon', 'anon NOT REFUSED'],
    ['stats', 'stats NOT REFUSED'],
    ['places', 'places NOT REFUSED'],
    ['switches', 'switches NOT REFUSED'],
    ['cross', 'cross NOT REFUSED'],
    ['status', 'status NOT REFUSED'],
    ['changed', 'status NOT REFUSED'],
    ['role', 'role NOT REFUSED'],
    ['grant', 'role NOT REFUSED'],
    ['grant-self', 'role NOT REFUSED'],
    ['grant-gone', 'role NOT REFUSED'],
    ['topic', 'topic NOT REFUSED'],
    ['arrival', 'arrival NOT REFUSED'],
    ['price', 'price NOT REFUSED'],
    ['rating-row', 'rating-row NOT REFUSED'],
    ['rating-stranger', 'rating-stranger NOT REFUSED'],
  ])('fails the run when the server lets %s through', async (weak, expected) => {
    expect(await failed(weak)).toEqual([expected]);
  });

  it.each([
    ['own', 'cross NOT PROVEN'],
    ['passenger', 'topic NOT PROVEN'],
    ['rating-totals', 'rating-row NOT PROVEN'],
    ['places-closed', 'places NOT PROVEN'],
    ['switches-closed', 'switches NOT PROVEN'],
    ['rating-closed', 'rating-stranger NOT PROVEN'],
  ])('does not count a refusal whose control fails (%s)', async (weak, expected) => {
    expect(await failed(weak)).toEqual([expected]);
  });

  it('switches ratings off after a killed run left them on with its planted rows', async () => {
    const { ports, sql } = server();
    const before = ports.sql;
    ports.sql = (text) => {
      const answered = before(text);
      if (text.startsWith('select value') && text.includes('features.ratings'))
        return sql.some((sent) => sent.startsWith("update public.app_settings set value = 'false'"))
          ? 'false'
          : 'true';
      if (text.startsWith('select count(*) from public.trips')) return '1';
      return answered;
    };
    await attackRun(ports);
    expect(sql.at(-1)).toContain("set value = 'false'::jsonb where key = 'features.ratings';");
    // Off before the planted rows go, or a second killed run would lose the sign of the first.
    const off = sql.findIndex((t) =>
      t.startsWith("update public.app_settings set value = 'false'"),
    );
    expect(off).toBeGreaterThan(-1);
    expect(off).toBeLessThan(sql.findIndex((t) => t.startsWith('begin;')));
  });

  it('does not count an attempt that could not run, and still removes what it planted', async () => {
    const { ports, sql } = server();
    ports.joins = () => Promise.reject(new Error('no answer'));
    const run = await attackRun(ports);
    expect(run.ok).toBe(false);
    expect(run.outcomes.find((outcome) => outcome.id === 'topic')?.verdict).toBe('NOT PROVEN');
    expect(sql.at(-1)).toMatch(/delete from public\.trips/);
  });

  it('clears its own rows first and last, the arrival events an attempt got through included', async () => {
    const { ports, sql } = server('arrival');
    await attackRun(ports);
    const cleared = sql.filter((text) => text.includes('delete from public.trips'));
    expect(cleared).toHaveLength(2);
    for (const text of cleared) {
      expect(text).toContain('delete from public.arrival_events');
      expect(text.indexOf('delete from public.ratings')).toBeLessThan(
        text.indexOf('delete from public.bookings'),
      );
      expect(text).toContain('delete from public.ratings');
      expect(text.indexOf('delete from public.arrival_events')).toBeLessThan(
        text.indexOf('delete from public.trips'),
      );
    }
  });

  it('keeps the verdicts and fails the run when the clean-up fails', async () => {
    const { ports } = server();
    const inner = ports.sql;
    let clears = 0;
    ports.sql = (text) => {
      if (text.includes('delete from public.trips') && ++clears === 2)
        throw new Error('Key (id)=(0f8fad5b-d9cb-469f-a165-70867728950e) is still referenced');
      return inner(text);
    };
    const run = await attackRun(ports);
    expect(run.outcomes).toHaveLength(ATTACKS.length);
    expect(run.ok).toBe(false);
    const text = report(run, { day: '2026-12-24', commit: 'abc1234' });
    expect(text).toContain('CLEAN-UP FAILED');
    expect(text).not.toContain('0f8fad5b');
  });

  it('hands its undo to the caller, for a run that is interrupted', async () => {
    const { ports, sql } = server();
    let undo: (() => void) | undefined;
    await attackRun(ports, (planted) => {
      undo = planted;
    });
    const before = sql.length;
    undo?.();
    expect(sql.slice(before).join('')).toContain('delete from public.trips');
  });

  it('writes a report that holds no token and no account id', async () => {
    const { ports } = server();
    const text = report(await attackRun(ports), { day: '2026-12-24', commit: 'abc1234' });
    expect(text).toContain('Commit: abc1234');
    expect(text).toContain('not built yet');
    expect(text).not.toMatch(/uid-|karim\.haddad|maya\.khoury|rami\.kassab/);
  });
});

describe('targetProblem: the local stack only', () => {
  it('takes no argument and a local address', () => {
    expect(targetProblem([], {})).toBeUndefined();
    expect(targetProblem([], { SUPABASE_API_URL: 'http://localhost:54321' })).toBeUndefined();
  });

  it.each([
    [['--target', 'staging'], {}],
    [['https://api.cousj-staging.example.test'], {}],
    [[], { SUPABASE_API_URL: 'https://api.cousj-staging.example.test' }],
    [[], { SUPABASE_API_URL: 'http://127.0.0.1.example.test' }],
    [[], { SUPABASE_API_URL: 'not an address' }],
    [[], { DOCKER_HOST: 'ssh://deploy@host.example.test' }],
  ] as [string[], Record<string, string>][])('refuses %j %j', (argv, env) => {
    expect(targetProblem(argv, env)).toMatch(/local stack/);
  });
});
