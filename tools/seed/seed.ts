// The demo seed (design 02 §14.2–§14.4, demo script §8; B23 parts a1 and a2): the 40 fictitious members of
// packages/test-fixtures/personas.json and the trips of supabase/seed/demo.json, as SQL for the local
// database. Every date is relative to the reset instant, in Beirut time, so the same instant always gives the
// same bytes. It writes only the tables already on main: the rides (requests, bookings, chats) are tools/seed/seed-rides.ts,
// the weekly series and the drivers' live-location consent tools/seed/seed-series.ts, the reports and the contest
// tools/seed/seed-safety.ts, and the rest of 02 §14.4 arrives with its steps. Prints the script with `node tools/seed/seed.ts --now <iso>`.
import { createHash } from 'node:crypto';
import { read } from '../checks/lib/repo.ts';
import { carsSql } from './seed-cars.ts';
import { extrasSql } from './seed-extras.ts';
import { impactSql } from './seed-impact.ts';
import { ridesSql } from './seed-rides.ts';
import { safetySql } from './seed-safety.ts';
import { marksSql } from './seed-marks.ts';
import { ratingsSql } from './seed-ratings.ts';
import { seriesSql } from './seed-series.ts';

type Group = 'student' | 'teacher' | 'psg';
type State = 'active' | 'suspended' | 'banned' | 'not_onboarded';
export type Point = [number, number];

interface Persona {
  username: string;
  first: string;
  last: string;
  group: Group;
  code?: string;
  email: string;
  sub: string;
  oid: string | null;
  tid: string;
  refused?: string;
}

interface TripSpec {
  key: string;
  id: string;
  driver: string;
  campus: string;
  direction: 'to_campus' | 'from_campus';
  day: 't1' | 't2' | 'today' | 'monday' | 'wednesday' | number;
  time?: string;
  offsetS?: number;
  promiseMin?: number;
  seats: number;
  start: string;
  via: string[];
  status: 'scheduled' | 'completed' | 'lapsed' | 'cancelled';
  passengers: string[];
}

type PlaceKind = 'landmark' | 'highway_exit' | 'meeting_point';
interface PlaceSpec {
  name: string;
  kind: PlaceKind;
  locality: string;
  district: string;
}

interface DemoData {
  states: Record<string, State>;
  roles: Record<string, ('admin' | 'moderator')[]>;
  drivers: string[];
  homeCampus: Record<string, string>;
  /** The faculty code (the B23 faculty migration) of each onboarded member; a PSG member may have none (02 §14.3). */
  faculty: Record<string, string>;
  blocks: [string, string][];
  campuses: Record<string, Point>;
  points: Record<string, Point>;
  places: PlaceSpec[];
  trips: TripSpec[];
}

export interface PlanMember {
  username: string;
  first: string;
  last: string;
  group: Group;
  email: string;
  sub: string;
  oid: string;
  tid: string;
  state: State;
  driver: boolean;
  homeCampus: string | null;
  faculty: string | null;
  roles: ('admin' | 'moderator')[];
  verifiedAt: string | null;
}

export interface PlanTrip {
  key: string;
  id: string;
  driver: string;
  campus: string;
  direction: 'to_campus' | 'from_campus';
  status: TripSpec['status'];
  occurrenceDate: string;
  departureAt: string;
  latestArrivalAt: string | null;
  plannedArrivalAt: string;
  windowEndAt: string;
  seats: number;
  start: { label: string; lon: number; lat: number };
  line: Point[];
  distanceM: number;
  durationS: number;
  passengers: string[];
}

export interface DemoPlan {
  tenant: string;
  issuer: string;
  members: PlanMember[];
  trips: PlanTrip[];
  blocks: [string, string][];
}

const data = JSON.parse(read('supabase/seed/demo.json')) as DemoData;
/** The reference places beyond the demo layer's points (02 §14.4): public places with their own points (ODbL). */
const reference = JSON.parse(read('supabase/seed/demo-places.json')) as {
  places: (PlaceSpec & { lon: number; lat: number })[];
  corrected: Record<string, Point>;
  kept: string[];
};
const personaFile = JSON.parse(read('packages/test-fixtures/personas.json')) as {
  tenant: string;
  personas: Persona[];
};

/** The campus reference points of the b23_reference_rows migration (seed.test.ts checks they match). */
export const CAMPUS_POINTS: Readonly<Record<string, Point>> = data.campuses;
/** The local Keycloak realm's issuer (01 §5.2.3), as the pgTAP fixtures write it. */
const ISSUER = 'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev';
/** A seeded estimate's average speed: about 36 km/h in the morning traffic. No OSRM yet (B15). */
const SPEED_M_PER_S = 10;
const DAY_MS = 86_400_000;

const beirut = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Beirut',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function parts(instant: Date): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of beirut.formatToParts(instant)) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return out;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** The Beirut calendar day of an instant, YYYY-MM-DD. */
export function beirutDate(instant: Date): string {
  const p = parts(instant);
  return `${String(p['year'])}-${pad(p['month'] ?? 0)}-${pad(p['day'] ?? 0)}`;
}

/** An instant's Beirut day, clock (HH:MM) and ISO weekday (1 = Monday). */
export function beirutClock(iso: string): { date: string; time: string; weekday: number } {
  const instant = new Date(iso);
  const p = parts(instant);
  const date = beirutDate(instant);
  return {
    date,
    time: `${pad(p['hour'] ?? 0)}:${pad(p['minute'] ?? 0)}`,
    weekday: isoWeekday(date),
  };
}

/** ISO weekday of a calendar day (1 = Monday … 7 = Sunday). */
function isoWeekday(date: string): number {
  return ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The first day after `date` that is not a Monday (demo script §8.1 (5)). */
export function notMondayAfter(date: string): string {
  const next = addDays(date, 1);
  return isoWeekday(next) === 1 ? addDays(next, 1) : next;
}

/** The instant of a Beirut wall-clock time on a day (DST-safe: the offset is read at that instant). */
export function beirutInstant(date: string, time: string): Date {
  const guess = Date.parse(`${date}T${time}:00Z`);
  const p = parts(new Date(guess));
  const asUtc = Date.UTC(
    p['year'] ?? 0,
    (p['month'] ?? 1) - 1,
    p['day'] ?? 1,
    p['hour'],
    p['minute'],
    p['second'],
  );
  return new Date(guess - (asUtc - guess));
}

export function haversineM([lon1, lat1]: Point, [lon2, lat2]: Point): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(a));
}

/** The distance in km from a point to the nearest vertex of a line (the seeded lines are dense enough). */
export function nearestKm(line: readonly Point[], point: Point): number {
  return Math.min(...line.map((vertex) => haversineM(vertex, point))) / 1000;
}

export interface DemoPlace extends PlaceSpec {
  /** A fixed id (the same on every reset), so a place that is already there is recognised. */
  id: string;
  point: Point;
}

/**
 * The common spots of the demo layer (02 §6.2.2, 05 M17): approximate public points (town centres, squares,
 * motorway exits), each at the point the trips already use. Never a home, never a campus gate.
 */
export function demoPlaces(): DemoPlace[] {
  const specs: (PlaceSpec & { point: Point })[] = [
    ...data.places.map((place) => ({ ...place, point: pointOf(place.name, data.points) })),
    ...reference.places.map(({ lon, lat, ...place }) => ({ ...place, point: [lon, lat] as Point })),
  ];
  return specs.map((place) => {
    const hex = createHash('md5').update(`cousj-demo-place:${place.name}`).digest('hex');
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    return { ...place, id };
  });
}

/**
 * The common spots as SQL. `public.places` is kept by the staging wipe, so a second load must add nothing: a row
 * whose id or name is already there is left exactly as it is (never updated, never duplicated).
 */
export function placesSql(): string {
  const values = rows(
    demoPlaces().map((p) => [
      `${lit(p.id)}::uuid`,
      lit(p.name),
      `${lit(p.kind)}::public.place_kind`,
      `${pointSql(reference.corrected[p.name] ?? p.point)}::geography`,
      lit(p.locality),
      lit(p.district),
    ]),
  );
  return `-- Common spots (public places only): loaded once, kept by the wipe, never overwritten.
insert into public.places (id, name, kind, location, locality, district)
select v.id, v.name, v.kind, v.location, v.locality, v.district
from (values
${values}
) as v (id, name, kind, location, locality, district)
where not exists (select 1 from public.places p where p.id = v.id or p.name = v.name)
on conflict (id) do nothing;
`;
}

/**
 * A town the reference migration put on its node, while the demo's trips and pins are built on its earlier point: at
 * the node, the demo's own pin would be named after a neighbour. Only a row still at the node moves back.
 */
export function keptPlacesSql(): string {
  return demoPlaces()
    .filter((p) => reference.kept.includes(p.name))
    .map(
      (p) => `-- A kept town moves back from its node (demo-places.json).
update public.places set location = ${pointSql(p.point)}::geography
where id = ${lit(p.id)}::uuid and extensions.st_dwithin(location, ${pointSql(reference.corrected[p.name] ?? p.point)}::geography, 1);
`,
    )
    .join('');
}

/** Where a place sits once the demo data is loaded. */
export function seededPoint(place: DemoPlace): Point {
  if (reference.kept.includes(place.name)) return place.point;
  return reference.corrected[place.name] ?? place.point;
}

export interface Locality {
  id: string;
  name: string;
  district: string;
  /** The wider area: the district, or for 'Other' the district's own name. */
  area: string;
  point: Point;
}

/** The town and village names of the place-name search (B94; supabase/seed/localities.json, public map names). */
export function localities(): Locality[] {
  const file = JSON.parse(read('supabase/seed/localities.json')) as {
    localities: [string, string, string, number, number][];
  };
  return file.localities.map(([name, district, area, lon, lat]) => {
    const hex = createHash('md5')
      .update(`cousj-locality:${name}:${String(lon)}:${String(lat)}`)
      .digest('hex');
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    return { id, name, district, area, point: [lon, lat] };
  });
}

/** One spelling of a name: case, hyphens, "el"/"al" and doubled letters do not make another place. */
const spellingSql = (column: string): string =>
  `regexp_replace(regexp_replace(private.place_key(${column}, ''), '\\m(el|al) ', '', 'g'), '(.)\\1+', '\\1', 'g')`;

/**
 * The town names as SQL, for the search's own table. A town that a place within 3 km already names, under either
 * spelling, is left to the place, so the search offers it once. A reload replaces every row with the file's.
 */
export function localitiesSql(): string {
  const all = localities();
  const values = rows(
    all.map((l) => [
      `${lit(l.id)}::uuid`,
      lit(l.name),
      `${pointSql(l.point)}::geography`,
      lit(l.area),
      lit(l.district),
    ]),
  );
  return `-- Town and village names, read by the place-name search only (B94).
delete from private.place_names;
insert into private.place_names (id, name, location, locality, district)
select v.id, v.name, v.location, v.locality, v.district
from (values
${values}
) as v (id, name, location, locality, district)
-- "El Hamra" stays beside the Hamra spot: the search matches the typed words as they are.
where v.name = 'El Hamra' or not exists (select 1 from public.places p
  where p.active and p.kind <> 'campus_gate' and extensions.st_dwithin(p.location, v.location, 3000)
    and ${spellingSql('p.name')} = ${spellingSql('v.name')});
`;
}

/** A demo point by name (a public spot or road waypoint, never a home). */
export function pointNamed(name: string): Point {
  return pointOf(name, data.points);
}

function pointOf(name: string, table: Record<string, Point>): Point {
  const point = table[name];
  if (point === undefined) throw new Error(`demo seed: no point named ${name}`);
  return point;
}

function planTrip(spec: TripSpec, now: Date, today: string): PlanTrip {
  let date: string;
  let departure: Date;
  if (spec.day === 'today') {
    departure = new Date(now.getTime() + (spec.offsetS ?? 0) * 1000);
    date = beirutDate(departure);
  } else {
    const t1 = notMondayAfter(today);
    // "Next Monday" (02 §14.2), and likewise the CSH series' Wednesday (§14.4), is the first such weekday within
    // the 7-day horizon (03 §4.2, trip.publish_horizon in Beirut days): on that weekday before the trip's time,
    // that same morning, since next week's would be past it.
    const weekdayDate = (weekday: number): string => {
      const ahead = (weekday - isoWeekday(today) + 7) % 7;
      const sameDay = ahead === 0 && beirutClock(now.toISOString()).time < (spec.time ?? '');
      return addDays(today, ahead === 0 && !sameDay ? 7 : ahead);
    };
    date =
      spec.day === 't1'
        ? t1
        : spec.day === 't2'
          ? notMondayAfter(t1)
          : spec.day === 'monday'
            ? weekdayDate(1)
            : spec.day === 'wednesday'
              ? weekdayDate(3)
              : addDays(today, spec.day);
    departure = beirutInstant(date, spec.time ?? '');
  }
  const campus = pointOf(spec.campus, data.campuses);
  const start = pointOf(spec.start, data.points);
  const via = spec.via.map((name) => pointOf(name, data.points));
  const line: Point[] =
    spec.direction === 'to_campus' ? [start, ...via, campus] : [campus, ...via, start];
  const distanceM = Math.round(
    line.slice(1).reduce((sum, p, i) => sum + haversineM(line[i] ?? p, p), 0),
  );
  const durationS = Math.round(distanceM / SPEED_M_PER_S);
  const planned = new Date(departure.getTime() + durationS * 1000);
  const latest =
    spec.direction === 'to_campus'
      ? new Date(departure.getTime() + (spec.promiseMin ?? 0) * 60_000)
      : null;
  return {
    key: spec.key,
    id: spec.id,
    driver: spec.driver,
    campus: spec.campus,
    direction: spec.direction,
    status: spec.status,
    occurrenceDate: date,
    departureAt: departure.toISOString(),
    latestArrivalAt: latest?.toISOString() ?? null,
    plannedArrivalAt: planned.toISOString(),
    windowEndAt: new Date((latest ?? planned).getTime() + 30 * 60_000).toISOString(),
    seats: spec.seats,
    start: { label: spec.start, lon: start[0], lat: start[1] },
    line,
    distanceM,
    durationS,
    passengers: spec.passengers,
  };
}

/**
 * The issuer a seeded identity names (auth.identities, private.identity_links). Local, it is the dev Keycloak's; on
 * staging it is the host's own realm, `https://idp.<domain>/realms/<realm>` (demo-reset.sh passes KEYCLOAK_ISSUER_URL).
 * Anything else is refused, so a typo cannot seed identities no sign-in will ever match.
 */
export const ISSUER_SHAPE =
  /^https?:\/\/[a-z0-9]+(?:[.-][a-z0-9]+)*(?::\d{1,5})?\/realms\/[A-Za-z0-9_-]+$/;

export interface DemoOptions {
  /** Seconds from the reset to today's departure, in place of demo.json's (the phone flows need it soon). */
  todayInS?: number;
}

/** The whole demo layer for a reset at `now`; `issuer` is the realm the identities belong to (default: local). */
export function demoPlan(now: Date, issuer: string = ISSUER, options: DemoOptions = {}): DemoPlan {
  if (!ISSUER_SHAPE.test(issuer))
    throw new Error('seed: the issuer must look like https://host/realms/name');
  const today = beirutDate(now);
  const trips = data.trips.map((spec) =>
    planTrip(
      spec.day === 'today' && options.todayInS !== undefined
        ? { ...spec, offsetS: options.todayInS }
        : spec,
      now,
      today,
    ),
  );
  // 02 §14.3, S0-38: the mark at the first completed drive with a completed booking, or the first completed
  // booking, oldest first, as private.mark_verified will stamp it (B38).
  const verified = new Map<string, string>();
  const done = trips.filter((t) => t.status === 'completed' && t.passengers.length > 0);
  done.sort((a, b) => a.plannedArrivalAt.localeCompare(b.plannedArrivalAt));
  for (const t of done) {
    for (const who of [t.driver, ...t.passengers]) {
      if (!verified.has(who)) verified.set(who, t.plannedArrivalAt);
    }
  }
  const members = personaFile.personas
    .filter((p) => p.refused === undefined)
    .map((p): PlanMember => {
      const state = (p.code === undefined ? undefined : data.states[p.code]) ?? 'active';
      return {
        username: p.username,
        first: p.first,
        last: p.last,
        group: p.group,
        email: p.email,
        sub: p.sub,
        oid: p.oid ?? '',
        tid: p.tid,
        state,
        driver: data.drivers.includes(p.username),
        homeCampus: state === 'not_onboarded' ? null : (data.homeCampus[p.username] ?? null),
        faculty: state === 'not_onboarded' ? null : (data.faculty[p.username] ?? null),
        roles: (p.code === undefined ? undefined : data.roles[p.code]) ?? [],
        verifiedAt: verified.get(p.username) ?? null,
      };
    });
  return { tenant: personaFile.tenant, issuer, members, trips, blocks: data.blocks };
}

export const lit = (value: string | number | boolean | null): string =>
  value === null
    ? 'null'
    : typeof value === 'string'
      ? `'${value.replaceAll("'", "''")}'`
      : String(value);
const ts = (iso: string | null): string => (iso === null ? 'null' : `${lit(iso)}::timestamptz`);
const pointSql = ([lon, lat]: Point): string =>
  lit(`SRID=4326;POINT(${String(lon)} ${String(lat)})`);
export const rows = (list: string[][]): string =>
  list.map((r) => `  (${r.join(', ')})`).join(',\n');

/** The demo layer as SQL, without its transaction (the integration test runs it inside its own). */
export function demoSql(now: Date, issuer: string = ISSUER, options: DemoOptions = {}): string {
  const plan = demoPlan(now, issuer, options);
  const at = (ms: number): string => ts(new Date(now.getTime() + ms).toISOString());
  const byName = new Map(plan.members.map((m) => [m.username, m]));
  const id = (username: string): string => lit(byName.get(username)?.sub ?? '');
  const onboarded = plan.members.filter((m) => m.state !== 'not_onboarded');
  const out: string[] = [];
  out.push(`-- The CoUSJ demo seed (design 02 §14; B23 part a), generated by tools/seed/seed.ts for the reset of
-- ${now.toISOString()}. Fictitious people only. Local database only: it refuses a database with any account.
do $guard$
begin
  if exists (select 1 from auth.users) then
    raise exception 'demo seed refused: the database already holds an account (run it right after a local reset)';
  end if;
end
$guard$;
`);
  // GoTrue reads the four token columns as strings, so they are '' as on an account it creates itself: a NULL
  // fails every sign-in of the account ("converting NULL to string is unsupported").
  out.push(`insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new,
  email_change) values
${rows(
  plan.members.map((m) => [
    lit('00000000-0000-0000-0000-000000000000'),
    lit(m.sub),
    lit('authenticated'),
    lit('authenticated'),
    lit(m.email),
    at(-30 * DAY_MS),
    lit('{"provider": "keycloak", "providers": ["keycloak"]}'),
    lit('{}'),
    at(-30 * DAY_MS),
    at(-30 * DAY_MS),
    lit(''),
    lit(''),
    lit(''),
    lit(''),
  ]),
)};
`);
  // 02 §14.2: provider keycloak, provider_id = the Keycloak sub (spike S-SEED-1 checks GoTrue reuses it).
  out.push(`insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at,
  updated_at) values
${rows(
  plan.members.map((m) => [
    lit(m.sub),
    lit(m.sub),
    lit(JSON.stringify({ sub: m.sub, email: m.email, email_verified: true, iss: plan.issuer })),
    lit('keycloak'),
    at(-30 * DAY_MS),
    at(-30 * DAY_MS),
    at(-30 * DAY_MS),
  ]),
)};
`);
  out.push(`insert into public.profiles (id, first_name, last_name, badge, is_demo, home_campus_id, verified_at, faculty_code)
select v.id::uuid, v.first_name, v.last_name, v.badge::public.member_badge, true, c.id, v.verified_at::timestamptz,
  v.faculty
from (values
${rows(plan.members.map((m) => [lit(m.sub), lit(m.first), lit(m.last), lit(m.group), lit(m.homeCampus), lit(m.verifiedAt), lit(m.faculty)]))}
) as v (id, first_name, last_name, badge, campus, verified_at, faculty)
left join public.campuses as c on c.code = v.campus;
`);
  out.push(`insert into public.profile_private (user_id, account_status, suspended_until, badge_source, onboarded_at)
values
${rows(
  plan.members.map((m) => [
    lit(m.sub),
    `${lit(m.state === 'suspended' || m.state === 'banned' ? m.state : 'active')}::public.account_status`,
    m.state === 'suspended' ? at(7 * DAY_MS) : 'null',
    `'idp_role'::public.badge_source`,
    m.state === 'not_onboarded' ? 'null' : at(-30 * DAY_MS),
  ]),
)};
`);
  out.push(`insert into private.identity_links (user_id, provider, issuer, tid, oid, email) values
${rows(plan.members.map((m) => [lit(m.sub), lit('keycloak'), lit(plan.issuer), lit(m.tid), lit(m.oid), lit(m.email)]))};
`);
  const admin = plan.members.find((m) => m.roles.includes('admin'));
  out.push(`insert into public.user_roles (user_id, role, granted_by, reason) values
${rows(
  plan.members.flatMap((m) =>
    m.roles.map((role) => [
      lit(m.sub),
      `${lit(role)}::public.staff_role`,
      role === 'admin' ? 'null' : lit(admin?.sub ?? null),
      lit(role === 'admin' ? 'deployment bootstrap' : 'moderation duty for the demo'),
    ]),
  ),
)};
`);
  out.push(`insert into public.attestations (user_id, kind, text_version, attested_at, valid_until) values
${rows([
  ...onboarded.map((m) => [
    lit(m.sub),
    `'age_18_plus'::public.attestation_kind`,
    lit('age_18_plus@v1'),
    at(-30 * DAY_MS),
    'null',
  ]),
  ...onboarded
    .filter((m) => m.driver)
    .map((m) => [
      lit(m.sub),
      `'driver_licence_insurance'::public.attestation_kind`,
      lit('driver_licence_insurance@v1'),
      at(-30 * DAY_MS),
      at(335 * DAY_MS),
    ]),
])};
`);
  out.push(`insert into public.consents (user_id, purpose, action, text_version, created_at) values
${rows(
  onboarded.flatMap((m) => [
    [
      lit(m.sub),
      `'charter'::public.consent_purpose`,
      `'grant'::public.consent_action`,
      lit('charter@v1'),
      at(-30 * DAY_MS),
    ],
    [
      lit(m.sub),
      `'privacy_notice'::public.consent_purpose`,
      `'grant'::public.consent_action`,
      lit('privacy@v4'),
      at(-30 * DAY_MS),
    ],
  ]),
)};
`);
  out.push(`insert into public.blocks (blocker_id, blocked_id) values
${rows(plan.blocks.map(([a, b]) => [id(a), id(b)]))};
`);
  out.push(`insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, status, route_line,
  route_distance_m, route_duration_s, base_distance_m, base_duration_s, route_version, route_status, cancelled_at,
  cancelled_by)
select v.id::uuid, v.day::date, v.driver::uuid, c.id, v.direction::public.trip_direction, v.pin::extensions.geography,
  v.label, v.dep::timestamptz, v.latest::timestamptz, v.planned::timestamptz, v.window_end::timestamptz,
  v.seats::smallint, v.status::public.trip_status, v.line::extensions.geography, v.dist, v.dur, v.dist, v.dur, 1,
  'estimated',
  -- B36's trips_cancelled_chk: a cancelled trip carries its cancel time; its driver (a member) cancelled it the day before.
  case when v.status = 'cancelled' then v.dep::timestamptz - interval '1 day' end,
  case when v.status = 'cancelled' then 'member'::public.actor_kind end
from (values
${rows(
  plan.trips.map((t) => [
    lit(t.id),
    lit(t.occurrenceDate),
    id(t.driver),
    lit(t.campus),
    lit(t.direction),
    pointSql([t.start.lon, t.start.lat]),
    lit(t.start.label),
    lit(t.departureAt),
    lit(t.latestArrivalAt),
    lit(t.plannedArrivalAt),
    lit(t.windowEndAt),
    String(t.seats),
    lit(t.status),
    lit(
      `SRID=4326;LINESTRING(${t.line.map(([lon, lat]) => `${String(lon)} ${String(lat)}`).join(', ')})`,
    ),
    String(t.distanceM),
    String(t.durationS),
  ]),
)}
) as v (id, day, driver, campus, direction, pin, label, dep, latest, planned, window_end, seats, status, line, dist, dur)
join public.campuses as c on c.code = v.campus;
`);
  // 02 §6.3.4: to campus, the driver's start then the campus; from campus, the campus then the driver's end.
  out.push(`insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at, status)
select t.id, s.seq, s.kind::public.stop_kind, case when s.driver_end then t.driver_id end,
  case when s.driver_end then t.home_pin else c.location end,
  case when s.driver_end then t.home_label else c.short_name end,
  case when s.seq = 0 then t.departure_at else t.planned_arrival_at end,
  (case when t.status = 'completed' then 'done' else 'pending' end)::public.stop_status
from public.trips as t
join public.campuses as c on c.id = t.campus_id
cross join lateral (values
  (0::smallint, 'origin', t.direction = 'to_campus'),
  (1::smallint, 'destination', t.direction = 'from_campus')
) as s (seq, kind, driver_end)
where t.id = any (array[${plan.trips.map((t) => lit(t.id)).join(', ')}]::uuid[]);
`);
  out.push(placesSql());
  out.push(keptPlacesSql());
  out.push(localitiesSql());
  out.push(ridesSql(plan, now));
  out.push(seriesSql(plan, now));
  out.push(safetySql(plan, now));
  out.push(marksSql(plan, now));
  out.push(ratingsSql(plan, now));
  out.push(extrasSql(plan, now));
  out.push(carsSql(plan));
  out.push(impactSql(plan, now));
  return out.join('\n');
}

/** The script demo:reset loads: the demo layer in one transaction, so a failure leaves nothing half-seeded. */
export function demoScript(now: Date, issuer: string = ISSUER, options: DemoOptions = {}): string {
  return `begin;\n${demoSql(now, issuer, options)}\ncommit;\n`;
}

/** Every e-mail address in `text` that is not on a reserved .test domain (02 §14.2). */
export function emailsOutsideTest(text: string): string[] {
  return [...text.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)]
    .map((match) => match[0])
    .filter((address) => !address.toLowerCase().endsWith('.test'));
}

/**
 * The command line: `--now <iso>` (default: now), `--issuer <https://host/realms/name>` (default: the local Keycloak's)
 * and `--no-transaction`, which prints the script without its own begin/commit so a caller (demo-reset.sh on
 * staging) can run a wipe and the load as one transaction. Anything else is refused.
 */
export function parseArgs(argv: readonly string[]): { now: Date; issuer: string; bare: boolean } {
  let now = new Date();
  let issuer = ISSUER;
  let bare = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--now') {
      now = new Date(argv[(i += 1)] ?? '');
      if (Number.isNaN(now.getTime())) {
        throw new Error('seed: --now takes an ISO instant, e.g. --now 2027-01-18T06:00:00Z');
      }
    } else if (arg === '--issuer') {
      issuer = argv[(i += 1)] ?? '';
      if (!ISSUER_SHAPE.test(issuer)) {
        throw new Error(
          'seed: --issuer takes a realm URL, e.g. https://idp.example.test/realms/usj-dev',
        );
      }
    } else if (arg === '--no-transaction') {
      bare = true;
    } else {
      throw new Error(`seed: unknown argument ${String(arg)}`);
    }
  }
  return { now, issuer, bare };
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  try {
    const { now, issuer, bare } = parseArgs(process.argv.slice(2));
    process.stdout.write(bare ? demoSql(now, issuer) : demoScript(now, issuer));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 2;
  }
}
