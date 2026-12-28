// The refused attempts of design 08 §25.7 (B50), shown on our own LOCAL stack: each sends what an attacker would
// send and prints the refusal. An attempt counts only when the answer is the refusal expected and its control works
// (so a wrong address is not read as a refusal). The same run is archived in security/reports/<date>/demo-attacks.txt.
// Fictitious personas only; no token, key or account id is printed. The trip, seat and live session it plants are
// removed at the end, on Ctrl-C, and at the next run's start; the personas' accounts and sign-ins stay.
// Usage: bash security/demo-attacks.sh (after pnpm dev:up and pnpm db:reset)
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';
import { dockerEndpointProblem, localDay } from './all.ts';

/** What PostgREST answered: its status, the error's code, hint and details, and how many rows came back. */
export interface Answer {
  status: number;
  code: string;
  hint: string;
  details: string;
  rows: number;
}

export interface Ports {
  signIn: (username: string) => Promise<{ jwt: string; uid: string }>;
  rest: (method: string, path: string, bearer: string | null, body?: unknown) => Promise<Answer>;
  /** Whether a private Realtime topic lets this member join. */
  joins: (jwt: string, topic: string) => Promise<boolean>;
  /** SQL as the database's owner: what is planted, and the owner's view of what an attempt changed. */
  sql: (text: string) => string;
}

type Who = { jwt: string; uid: string };
interface World {
  ports: Ports;
  driver: Who;
  passenger: Who;
  outsider: Who;
  tripId: string;
  sessionId: string;
  /** A completed ride of the passenger with the driver, rated by the passenger only. */
  rideId: string;
}
interface Result {
  refused: boolean;
  /** The control worked, so the refusal is about the attempt and not about a broken request. */
  proven: boolean;
  seen: string;
}
interface Attack {
  id: string;
  title: string;
  /** Absent: the thing it would attack does not exist yet. */
  run?: (world: World) => Promise<Result>;
}

const said = (answer: Answer): string =>
  [
    `HTTP ${String(answer.status)}`,
    answer.code,
    // Only the app's own error keys: PostgREST's advice (a GRANT, a function it did find) is not part of a refusal.
    answer.hint.startsWith('errors.') ? answer.hint : '',
    answer.status < 300 ? `${String(answer.rows)} rows` : '',
  ]
    .filter((part) => part !== '')
    .join(' ');
const denied = (answer: Answer): boolean => answer.code === '42501' && answer.status >= 400;

export const ATTACKS: Attack[] = [
  {
    id: 'anon',
    title: 'Read member profiles without signing in',
    run: async ({ ports, passenger }) => {
      const path = 'profiles?select=id&limit=1';
      const attempt = await ports.rest('GET', path, null);
      const control = await ports.rest('GET', path, passenger.jwt);
      return { refused: denied(attempt), proven: control.status === 200, seen: said(attempt) };
    },
  },
  {
    id: 'cross',
    title: "Read another member's private profile",
    run: async ({ ports, driver, outsider }) => {
      const path = `profile_private?select=user_id&user_id=eq.${driver.uid}`;
      const attempt = await ports.rest('GET', path, outsider.jwt);
      const own = await ports.rest('GET', path, driver.jwt);
      return {
        refused: attempt.status === 200 && attempt.rows === 0,
        proven: own.status === 200 && own.rows === 1,
        seen: said(attempt),
      };
    },
  },
  {
    id: 'status',
    title: "Write a trip's status directly",
    run: async ({ ports, passenger, tripId }) => {
      const attempt = await ports.rest('PATCH', `trips?id=eq.${tripId}`, passenger.jwt, {
        status: 'cancelled',
      });
      const read = await ports.rest('GET', `trips?select=id&id=eq.${tripId}`, passenger.jwt);
      const now = ports.sql(`select status from public.trips where id = '${tripId}';`);
      return {
        refused: denied(attempt) && now === 'in_progress',
        proven: read.status === 200 && read.rows === 1,
        seen: `${said(attempt)}; the trip is still ${now}`,
      };
    },
  },
  {
    id: 'role',
    title: 'Give the admin role to oneself or a friend',
    run: async ({ ports, passenger, outsider }) => {
      const insert = await ports.rest('POST', 'user_roles', outsider.jwt, {
        user_id: outsider.uid,
        role: 'admin',
      });
      // For another member, so that the only thing in the way is the staff check.
      const call = await ports.rest('POST', 'rpc/admin_grant_role', outsider.jwt, {
        p_user_id: passenger.uid,
        p_role: 'admin',
        p_reason: 'attack script',
      });
      const held = ports.sql(
        `select count(*) from public.user_roles where user_id in ('${outsider.uid}', '${passenger.uid}');`,
      );
      return {
        refused:
          denied(insert) && call.status === 403 && call.hint === 'errors.forbidden' && held === '0',
        proven: true,
        seen: `insert: ${said(insert)}; admin_grant_role: ${said(call)}`,
      };
    },
  },
  { id: 'wallet-replay', title: 'Forge or replay a wallet event (X6)' },
  { id: 'double-spend', title: 'Spend the same wallet money twice at once (X6)' },
  {
    id: 'topic',
    title: "Listen to another trip's live position",
    run: async ({ ports, passenger, outsider, sessionId }) => {
      const topic = `live:${sessionId}`;
      // The booked passenger first: a join that works shows the topic exists and Realtime answers.
      const allowed = await ports.joins(passenger.jwt, topic);
      const attempt = await ports.joins(outsider.jwt, topic);
      return {
        refused: !attempt,
        proven: allowed,
        seen: attempt ? 'joined' : 'the join was refused',
      };
    },
  },
  {
    id: 'arrival',
    title: 'Send a position inside an arrival event',
    run: async ({ ports, driver, tripId }) => {
      const send = (trip: string, evidence: Record<string, number>) =>
        ports.rest('POST', 'rpc/report_arrival', driver.jwt, {
          p_trip_id: trip,
          p_booking_ids: null,
          p_source: 'driver_tap',
          p_client_event_id: randomUUID(),
          p_client_ts: new Date().toISOString(),
          p_evidence: evidence,
        });
      // A fictitious point on the sea off Beirut.
      const attempt = await send(tripId, { lat: 33.9, lng: 35.4 });
      // The same call without it, for a trip that does not exist: it gets as far as looking for the trip.
      const control = await send(randomUUID(), {});
      const kept = ports.sql(
        `select count(*) from public.arrival_events where trip_id = '${tripId}';`,
      );
      return {
        refused:
          attempt.status === 400 &&
          attempt.hint === 'errors.invalid_input' &&
          attempt.details.includes('"evidence"') &&
          kept === '0',
        proven: control.hint === 'errors.not_found',
        seen: `${said(attempt)}; arrival events kept: ${kept}`,
      };
    },
  },
  {
    id: 'price',
    title: 'Send a price with a seat request',
    run: async ({ ports, outsider }) => {
      // A trip that does not exist, so that nothing is written: the price is refused before the trip is looked for.
      const body = {
        p_trip_id: randomUUID(),
        p_pickup_lat: 33.98,
        p_pickup_lng: 35.62,
        p_pickup_label: 'Kaslik',
      };
      const path = 'rpc/create_ride_request';
      const attempt = await ports.rest('POST', path, outsider.jwt, {
        ...body,
        p_expected_price_minor: 1,
      });
      const control = await ports.rest('POST', path, outsider.jwt, body);
      return {
        refused:
          attempt.status === 400 &&
          attempt.hint === 'errors.invalid_input' &&
          attempt.details.includes('expected_price_minor'),
        proven: control.hint === 'errors.not_found',
        seen: `${said(attempt)} expected_price_minor`,
      };
    },
  },
  {
    id: 'rating-row',
    title: 'Read a single rating about yourself',
    run: async ({ ports, driver, rideId }) => {
      const attempt = await ports.rest(
        'GET',
        `ratings?select=stars&booking_id=eq.${rideId}`,
        driver.jwt,
      );
      const totals = await ports.rest('POST', 'rpc/get_my_rating_summary', driver.jwt, {});
      return {
        refused: attempt.status === 403 && attempt.code === '42501',
        proven: totals.status === 200,
        seen: said(attempt),
      };
    },
  },
  {
    id: 'rating-stranger',
    title: 'Rate a ride one was not on',
    run: async ({ ports, driver, outsider, rideId }) => {
      const send = (who: Who, tags: string[]) =>
        ports.rest('POST', 'rpc/submit_rating', who.jwt, {
          p_booking_id: rideId,
          p_stars: 1,
          p_tags: tags,
          p_client_request_id: randomUUID(),
        });
      const attempt = await send(outsider, []);
      // A party to the ride gets past the check on who was on it, and is stopped by a tag a passenger cannot have:
      // nothing is written.
      const control = await send(driver, ['safe_driving']);
      return {
        refused: attempt.status === 404 && attempt.hint === 'errors.not_found',
        proven: control.hint === 'errors.invalid_input' && control.details.includes('"tags"'),
        seen: said(attempt),
      };
    },
  },
  {
    id: 'stats',
    title: 'Read the admin statistics as a member',
    run: async ({ ports, outsider }) => {
      const attempt = await ports.rest('POST', 'rpc/admin_stats', outsider.jwt, {
        p_from: '2026-12-01',
        p_to: '2026-12-31',
      });
      // The app's own refusal shows the function was found and its staff check answered.
      return {
        refused: attempt.status === 403 && attempt.hint === 'errors.forbidden',
        proven: attempt.status === 200 || attempt.hint.startsWith('errors.'),
        seen: said(attempt),
      };
    },
  },
  {
    id: 'places',
    title: 'Search places without signing in',
    run: async ({ ports, outsider }) => {
      const send = (bearer: string | null) =>
        ports.rest('POST', 'rpc/search_places', bearer, { p_query: 'kaslik' });
      const attempt = await send(null);
      const control = await send(outsider.jwt);
      return {
        refused: denied(attempt),
        // A member is answered: with places, or with the switch's own refusal while it is off.
        proven: control.status === 200 || control.hint === 'errors.invalid_input',
        seen: said(attempt),
      };
    },
  },
  {
    id: 'switches',
    title: "Read another member's notification switches",
    run: async ({ ports, driver, outsider }) => {
      const attempt = await ports.rest(
        'GET',
        `notification_preferences?select=member_id&member_id=eq.${driver.uid}`,
        outsider.jwt,
      );
      const own = await ports.rest('POST', 'rpc/get_notification_preferences', driver.jwt, {});
      return {
        refused: denied(attempt),
        proven: own.status === 200 || own.hint === 'errors.invalid_input',
        seen: said(attempt),
      };
    },
  },
];

const UUID = /^[0-9a-f-]{36}$/;
// The planted rows have fixed ids, so a run that was killed is cleared by the next one.
const TRIP = '00000000-0000-4000-8000-00000000a771';
const BOOKING = '00000000-0000-4000-8000-00000000a772';
const SESSION = '00000000-0000-4000-8000-00000000a773';
const PAST_TRIP = '00000000-0000-4000-8000-00000000a774';
const RIDE = '00000000-0000-4000-8000-00000000a775';

/**
 * Removes the planted rows. An attempt that got through may have left rows that refuse deletion (arrival events are
 * append-only), so the owner sets the triggers aside for those, in one transaction.
 */
const CLEAR = `begin;
  set local session_replication_role = replica;
  delete from public.arrival_events where trip_id = '${TRIP}';
  delete from public.reliability_events where trip_id = '${TRIP}';
  delete from public.disputes where trip_id = '${TRIP}';
  set local session_replication_role = origin;
  delete from public.live_sessions where id = '${SESSION}';
  delete from public.ratings where booking_id = '${RIDE}';
  delete from public.bookings where id in ('${BOOKING}', '${RIDE}');
  delete from public.trips where id in ('${TRIP}', '${PAST_TRIP}');
  commit;`;

/** A trip of the driver that is under way with the passenger's seat and live session, and a past ride the passenger has
 * rated; returns the undo. */
function plant(world: World): () => void {
  const { ports, driver, passenger, outsider } = world;
  const ids = [driver, passenger, outsider].map((who) => `'${who.uid}'`).join(', ');
  // Planted rows still there mean a run was killed before its undo, so the ratings switch it turned on is still on.
  const killed = ports.sql(`select count(*) from public.trips where id = '${PAST_TRIP}';`) === '1';
  // Off first: the planted rows are the sign of the killed run, and CLEAR removes them.
  if (killed)
    ports.sql(
      `update public.app_settings set value = 'false'::jsonb where key = 'features.ratings';`,
    );
  ports.sql(CLEAR);
  const flags = ['features.live_location', 'features.ratings'].map((key) => ({
    key,
    value: ports.sql(`select value from public.app_settings where key = '${key}';`),
  }));
  const staff = ports.sql(
    `select count(*) from public.user_roles where user_id in ('${outsider.uid}', '${passenger.uid}');`,
  );
  let onboarded: string[] = [];
  const undo = () => {
    const reset = onboarded.map((id) => `'${id}'`).join(', ');
    ports.sql(
      [
        CLEAR,
        ...flags.map(({ key, value }) =>
          value === ''
            ? ''
            : `update public.app_settings set value = '${value}'::jsonb where key = '${key}';`,
        ),
        reset === ''
          ? ''
          : `update public.profile_private set onboarded_at = null where user_id in (${reset});`,
        // A role an attempt won is taken back.
        staff === '0'
          ? `delete from public.user_roles where user_id in ('${outsider.uid}', '${passenger.uid}');`
          : '',
      ].join('\n'),
    );
  };
  try {
    // A member who has not done the first run is refused everything, which would prove nothing.
    onboarded = ports
      .sql(
        `with u as (update public.profile_private set onboarded_at = now()
           where user_id in (${ids}) and onboarded_at is null returning user_id)
         select coalesce(string_agg(user_id::text, ','), '') from u;`,
      )
      .split(',')
      .filter((id) => UUID.test(id));
    ports.sql(
      `insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
         departure_at, latest_arrival_at, window_end_at, seats_total)
       select '${TRIP}', d.day, '${driver.uid}', c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
         (d.day + time '06:00') at time zone 'Asia/Beirut', (d.day + time '06:40') at time zone 'Asia/Beirut',
         (d.day + time '07:10') at time zone 'Asia/Beirut', 3
       from public.campuses as c, (select (now() at time zone 'Asia/Beirut')::date + 40 as day) as d
       where c.code = 'CST';
       insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
         window_end_at, edit_seq_seen)
       select '${BOOKING}', t.id, '${passenger.uid}', t.driver_id, 'confirmed', 'Kaslik', t.departure_at,
         t.window_end_at, 1
       from public.trips as t where t.id = '${TRIP}';
       update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now()
         where id = '${TRIP}';
       update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';
       insert into public.live_sessions (id, trip_id, driver_id, consent_version, started_at, expires_at)
       values ('${SESSION}', '${TRIP}', '${driver.uid}', 'live_location@v2', now(), now() + interval '2 hours');
       update public.app_settings set value = 'true'::jsonb where key = 'features.ratings';
       insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
         departure_at, latest_arrival_at, window_end_at, seats_total, status, completed_at)
       select '${PAST_TRIP}', d.day, '${driver.uid}', c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
         (d.day + time '06:00') at time zone 'Asia/Beirut', (d.day + time '06:40') at time zone 'Asia/Beirut',
         (d.day + time '07:10') at time zone 'Asia/Beirut', 3, 'completed',
         (d.day + time '06:40') at time zone 'Asia/Beirut'
       from public.campuses as c, (select (now() at time zone 'Asia/Beirut')::date - 1 as day) as d
       where c.code = 'CST';
       insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
         window_end_at, edit_seq_seen, completed_at)
       select '${RIDE}', t.id, '${passenger.uid}', t.driver_id, 'completed', 'Kaslik', t.departure_at,
         t.window_end_at, 1, t.completed_at
       from public.trips as t where t.id = '${PAST_TRIP}';
       insert into public.ratings (booking_id, trip_id, rater_id, ratee_id, ratee_role, stars, window_closes_at)
       values ('${RIDE}', '${PAST_TRIP}', '${passenger.uid}', '${driver.uid}', 'driver', 2, now() + interval '6 days');`,
    );
  } catch (error) {
    undo();
    throw error;
  }
  return undo;
}

/** An error's first line, without any id in it. */
export const short = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error))
    .split('\n')[0]
    ?.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '<id>') ?? '';

export interface Outcome {
  id: string;
  title: string;
  verdict: 'refused' | 'NOT REFUSED' | 'NOT PROVEN' | 'NOT BUILT';
  seen: string;
}

/** Every attempt, in the design's order. The run is good only when each one that can run was refused and proven. */
export async function attackRun(
  ports: Ports,
  planted: (undo: () => void) => void = () => undefined,
): Promise<Run> {
  const world: World = {
    ports,
    driver: await ports.signIn('karim.haddad'),
    passenger: await ports.signIn('maya.khoury'),
    outsider: await ports.signIn('rami.kassab'),
    tripId: TRIP,
    sessionId: SESSION,
    rideId: RIDE,
  };
  const undo = plant(world);
  planted(undo);
  let cleanup: string | undefined;
  const outcomes: Outcome[] = [];
  try {
    for (const { id, title, run } of ATTACKS) {
      if (run === undefined) {
        outcomes.push({
          id,
          title,
          verdict: 'NOT BUILT',
          seen: 'not built yet: nothing to attack',
        });
        continue;
      }
      try {
        const { refused, proven, seen } = await run(world);
        const verdict = !proven ? 'NOT PROVEN' : refused ? 'refused' : 'NOT REFUSED';
        outcomes.push({ id, title, verdict, seen });
      } catch (error) {
        outcomes.push({ id, title, verdict: 'NOT PROVEN', seen: `could not run: ${short(error)}` });
      }
    }
  } finally {
    try {
      undo();
    } catch (error) {
      cleanup = short(error);
    }
  }
  const ok =
    cleanup === undefined &&
    outcomes.every((o) => o.verdict === 'refused' || o.verdict === 'NOT BUILT');
  return { ok, outcomes, ...(cleanup === undefined ? {} : { cleanup }) };
}

export interface Run {
  ok: boolean;
  outcomes: Outcome[];
  /** Why the planted rows could not be removed. */
  cleanup?: string;
}

export function report(run: Run, at: { day: string; commit: string }): string {
  return [
    `Attack script (design 08 §25.7), local stack, ${at.day}`,
    'Command: bash security/demo-attacks.sh',
    `Commit: ${at.commit}`,
    '',
    ...run.outcomes.map((o) => `${o.verdict.padEnd(12)}${o.title}\n${' '.repeat(12)}${o.seen}`),
    '',
    ...(run.cleanup === undefined ? [] : [`CLEAN-UP FAILED (run pnpm db:reset): ${run.cleanup}`]),
    run.ok
      ? 'Every attempt that can run was refused.'
      : 'FAILED: an attempt was not refused, or its refusal is not proven.',
    '',
  ].join('\n');
}

/** Why this run may not start: the script attacks the local stack and nothing else. */
export function targetProblem(
  argv: string[],
  env: Record<string, string | undefined>,
): string | undefined {
  const only = 'demo-attacks runs on the local stack only:';
  if (argv.length > 0) return `${only} it takes no argument.`;
  const api = env['SUPABASE_API_URL'];
  if (api !== undefined && api !== '') {
    const host = URL.canParse(api) ? new URL(api).hostname : '';
    if (!['127.0.0.1', 'localhost'].includes(host)) return `${only} unset SUPABASE_API_URL.`;
  }
  const docker = env['DOCKER_HOST'];
  if (docker !== undefined && docker !== '' && dockerEndpointProblem(docker) !== undefined) {
    return `${only} unset DOCKER_HOST.`;
  }
  return undefined;
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const context = execFileSync(
    'docker',
    ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'],
    { encoding: 'utf8' },
  ).trim();
  const problem =
    targetProblem(process.argv.slice(2), process.env) ??
    targetProblem([], { DOCKER_HOST: context });
  if (problem !== undefined) {
    console.error(problem);
    process.exitCode = 2;
    return;
  }
  // Loaded only after the target is checked: reading them asks the local stack for its key.
  const { KEY, REST, psql, signIn } = await import('../pentest/lib/session.ts');
  const { API } = await import('../pentest/lib/sign-in.ts');
  const { createClient } = await import('@cousj/api-client');
  const clients: { removeAllChannels: () => Promise<unknown> }[] = [];
  let undo: (() => void) | undefined;
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => {
      undo?.();
      process.exit(130);
    });
  const ports: Ports = {
    signIn,
    sql: psql,
    rest: async (method, path, bearer, body) => {
      const response = await fetch(`${REST}/${path}`, {
        method,
        headers: {
          apikey: KEY,
          'content-type': 'application/json',
          ...(bearer === null ? {} : { authorization: `Bearer ${bearer}` }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      const json = (text === '' ? null : JSON.parse(text)) as Record<string, unknown> | null;
      const field = (name: string): string => (typeof json?.[name] === 'string' ? json[name] : '');
      return {
        status: response.status,
        code: field('code'),
        hint: field('hint'),
        details: field('details'),
        rows: Array.isArray(json) ? json.length : 0,
      };
    },
    joins: async (jwt, topic) => {
      const client = createClient(API, KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      clients.push(client);
      await client.realtime.setAuth(jwt);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('Realtime gave no answer to the join'));
        }, 15_000);
        client.channel(topic, { config: { private: true } }).subscribe((state, error) => {
          const status: string = state;
          if (status === 'SUBSCRIBED') resolve(true);
          else if (status === 'CHANNEL_ERROR' && /Unauthorized/.test(error?.message ?? ''))
            resolve(false);
          else return;
          clearTimeout(timer);
        });
      });
    },
  };
  let run: Run;
  try {
    run = await attackRun(ports, (planted) => {
      undo = planted;
    });
  } catch (error) {
    console.error(`demo-attacks: could not start: ${short(error)}`);
    process.exit(2);
  }
  await Promise.all(clients.map((client) => client.removeAllChannels()));
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).trim();
  const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: repoRoot, encoding: 'utf8' });
  const day = localDay(new Date());
  const text = report(run, {
    day,
    commit: dirty.trim() === '' ? commit : `${commit}, with uncommitted changes`,
  });
  const folder = join(repoRoot, 'security/reports', day);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'demo-attacks.txt'), text);
  console.log(text);
  process.exit(run.ok ? 0 : 1);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
