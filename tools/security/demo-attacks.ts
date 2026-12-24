// The refused attempts of design 08 §25.7 (B50), shown on our own LOCAL stack: each sends what an attacker would
// send and prints the refusal. An attempt counts only when the answer is the refusal expected and its control works
// (so a wrong address is not read as a refusal). The same run is archived in security/reports/<date>/demo-attacks.txt.
// Fictitious personas only; no token, key or account id is printed; what it plants it removes.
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
      const now = ports.sql(`select status from public.trips where id = '${tripId}';`);
      return {
        refused: denied(attempt) && now === 'in_progress',
        proven: now !== '',
        seen: `${said(attempt)}; the trip is still ${now}`,
      };
    },
  },
  {
    id: 'role',
    title: 'Give oneself the admin role',
    run: async ({ ports, outsider }) => {
      const insert = await ports.rest('POST', 'user_roles', outsider.jwt, {
        user_id: outsider.uid,
        role: 'admin',
      });
      const call = await ports.rest('POST', 'rpc/admin_grant_role', outsider.jwt, {
        p_user_id: outsider.uid,
        p_role: 'admin',
        p_reason: 'attack script',
      });
      const held = ports.sql(
        `select count(*) from public.user_roles where user_id = '${outsider.uid}';`,
      );
      return {
        refused: denied(insert) && call.status >= 400 && call.hint !== '' && held === '0',
        proven: held !== '',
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
      const attempt = await ports.rest('POST', 'rpc/report_arrival', driver.jwt, {
        p_trip_id: tripId,
        p_booking_ids: null,
        p_source: 'driver_tap',
        p_client_event_id: randomUUID(),
        p_client_ts: new Date().toISOString(),
        // A fictitious point on the sea off Beirut.
        p_evidence: { lat: 33.9, lng: 35.4 },
      });
      const kept = ports.sql(
        `select count(*) from public.arrival_events where trip_id = '${tripId}';`,
      );
      return {
        refused:
          attempt.status === 400 &&
          attempt.hint === 'errors.invalid_input' &&
          attempt.details.includes('evidence') &&
          kept === '0',
        proven: kept !== '',
        seen: `${said(attempt)}; arrival events kept: ${kept}`,
      };
    },
  },
  {
    id: 'price',
    title: 'Choose the price of a seat',
    run: async ({ ports, outsider }) => {
      // A trip that does not exist: the control reaches the function and writes nothing.
      const body = {
        p_trip_id: randomUUID(),
        p_pickup_lat: 33.98,
        p_pickup_lng: 35.62,
        p_pickup_label: 'Kaslik',
      };
      const path = 'rpc/create_ride_request';
      const attempt = await ports.rest('POST', path, outsider.jwt, { ...body, p_price_minor: 1 });
      const control = await ports.rest('POST', path, outsider.jwt, body);
      return {
        refused: attempt.status === 404 && attempt.code === 'PGRST202',
        proven: control.hint === 'errors.not_found',
        seen: `${said(attempt)} (no function takes a price)`,
      };
    },
  },
];

const UUID = /^[0-9a-f-]{36}$/;

/** A trip of the driver that is under way, the passenger's seat on it and its live session; returns the undo. */
function plant(world: World): () => void {
  const { ports, driver, passenger, outsider, tripId, sessionId } = world;
  const bookingId = randomUUID();
  const ids = [driver, passenger, outsider].map((who) => `'${who.uid}'`).join(', ');
  const flag = ports.sql(
    `select value from public.app_settings where key = 'features.live_location';`,
  );
  let onboarded: string[] = [];
  const undo = () => {
    const reset = onboarded.map((id) => `'${id}'`).join(', ');
    ports.sql(
      [
        flag === ''
          ? ''
          : `update public.app_settings set value = '${flag}'::jsonb where key = 'features.live_location';`,
        reset === ''
          ? ''
          : `update public.profile_private set onboarded_at = null where user_id in (${reset});`,
        `delete from public.live_sessions where id = '${sessionId}';`,
        `delete from public.bookings where id = '${bookingId}';`,
        `delete from public.trips where id = '${tripId}';`,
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
       select '${tripId}', d.day, '${driver.uid}', c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
         (d.day + time '06:00') at time zone 'Asia/Beirut', (d.day + time '06:40') at time zone 'Asia/Beirut',
         (d.day + time '07:10') at time zone 'Asia/Beirut', 3
       from public.campuses as c, (select (now() at time zone 'Asia/Beirut')::date + 40 as day) as d
       where c.code = 'CST';
       insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
         window_end_at, edit_seq_seen)
       select '${bookingId}', t.id, '${passenger.uid}', t.driver_id, 'confirmed', 'Kaslik', t.departure_at,
         t.window_end_at, 1
       from public.trips as t where t.id = '${tripId}';
       update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now()
         where id = '${tripId}';
       update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';
       insert into public.live_sessions (id, trip_id, driver_id, consent_version, started_at, expires_at)
       values ('${sessionId}', '${tripId}', '${driver.uid}', 'live_location@v2', now(), now() + interval '2 hours');`,
    );
  } catch (error) {
    undo();
    throw error;
  }
  return undo;
}

export interface Outcome {
  id: string;
  title: string;
  verdict: 'refused' | 'NOT REFUSED' | 'NOT PROVEN' | 'NOT BUILT';
  seen: string;
}

/** Every attempt, in the design's order. The run is good only when each one that can run was refused and proven. */
export async function attackRun(ports: Ports): Promise<{ ok: boolean; outcomes: Outcome[] }> {
  const world: World = {
    ports,
    driver: await ports.signIn('karim.haddad'),
    passenger: await ports.signIn('maya.khoury'),
    outsider: await ports.signIn('rami.kassab'),
    tripId: randomUUID(),
    sessionId: randomUUID(),
  };
  const undo = plant(world);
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
        const why = error instanceof Error ? error.message : String(error);
        outcomes.push({ id, title, verdict: 'NOT PROVEN', seen: `could not run: ${why}` });
      }
    }
  } finally {
    undo();
  }
  const ok = outcomes.every((o) => o.verdict === 'refused' || o.verdict === 'NOT BUILT');
  return { ok, outcomes };
}

export function report(
  run: { ok: boolean; outcomes: Outcome[] },
  at: { day: string; commit: string },
): string {
  return [
    `Attack script (design 08 §25.7), local stack, ${at.day}`,
    'Command: bash security/demo-attacks.sh',
    `Commit: ${at.commit}`,
    '',
    ...run.outcomes.map((o) => `${o.verdict.padEnd(12)}${o.title}\n${' '.repeat(12)}${o.seen}`),
    '',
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
  const run = await attackRun({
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
  });
  await Promise.all(clients.map((client) => client.removeAllChannels()));
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).trim();
  const day = localDay(new Date());
  const text = report(run, { day, commit });
  const folder = join(repoRoot, 'security/reports', day);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'demo-attacks.txt'), text);
  console.log(text);
  process.exit(run.ok ? 0 : 1);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
