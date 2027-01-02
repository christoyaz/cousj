// The Android lane's flow runner (design 09 §4.11, §5.6; B21): picks the flows of a suite, retries a failed one once,
// records each attempt, reports flaky flows, and lets a quarantined flow fail without failing the run.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { DB_CONTAINER } from '../checks/lib/containers.ts';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  CLEAR_BROWSER,
  RESET_ARGS,
  resetArgs,
  flowEnv,
  flowTimeoutMs,
  flowSql,
  switchSql,
  sceneVideos,
  parseArgs,
  parseQuarantine,
  partFlows,
  MAP_SETTING_ARGS,
  wantsMap,
  readFlows,
  recordScript,
  runSuite,
  type Flow,
  type Outcome,
} from './maestro-run.ts';

const flows = readFlows(join(repoRoot, 'e2e/maestro'));
const flow = (file: string, ...tags: string[]): Flow => ({ file, tags });
const SUITE = [flow('a/one.yaml', 'core'), flow('b/two.yaml', 'core', 'pin'), flow('c.yaml', 'x')];

/** Runs `SUITE` where each flow passes or fails its attempts as listed (default: passes). */
function run(
  attempts: Record<string, boolean[]> = {},
  options: { retry?: 0 | 1; quarantine?: string[] } = {},
): { outcome: Outcome; calls: string[] } {
  const calls: string[] = [];
  const left = structuredClone(attempts);
  const outcome = runSuite({
    flows: SUITE,
    suite: 'core',
    retry: options.retry ?? 1,
    quarantine: (options.quarantine ?? []).map((f) => ({
      flow: f,
      issue: 1,
      date: '2026-12-23',
    })),
    attempt: (f, n) => {
      calls.push(`${f}#${String(n)}`);
      return left[f]?.shift() ?? true;
    },
  });
  return { outcome, calls };
}

describe('the arguments', () => {
  // A gate runs a whole suite with an extra switched on (G-X5: core with features.urgence).
  it('takes switches to turn on after the suite name', () => {
    expect(parseArgs(['--suite', 'core+urgence+group_chat', '--reset'])).toMatchObject({
      suite: 'core',
      on: ['urgence', 'group_chat'],
    });
    expect(parseArgs(['--suite', 'core']).on).toBeUndefined();
    for (const suite of ['core+', '+urgence', "core+x'y", 'core+Urgence', 'core urgence'])
      expect(() => parseArgs(['--suite', suite, '--reset'])).toThrow(/unknown argument or value/);
    expect(() => parseArgs(['--suite', 'core+urgence'])).toThrow(/--reset/);
  });

  // An unknown name must not pass as a run with the switch on: the statement fails instead.
  it('switches each one on, and fails on a switch that does not exist', () => {
    expect(switchSql(undefined)).toBe('');
    expect(switchSql(['urgence', 'ratings'])).toBe(
      "update public.app_settings set value = 'true' where key = 'features.urgence';\n" +
        "select 1 / count(*) from public.app_settings where key = 'features.urgence';\n" +
        "update public.app_settings set value = 'true' where key = 'features.ratings';\n" +
        "select 1 / count(*) from public.app_settings where key = 'features.ratings';\n",
    );
  });

  it('names the suite, at most one retry, recording and the output folder', () => {
    expect(parseArgs(['--suite', 'core', '--retry', '1', '--record', '--out', 'out'])).toEqual({
      suite: 'core',
      retry: 1,
      record: true,
      out: 'out',
      reset: false,
      minutes: 60,
      fontScale: '1.0',
    });
    expect(parseArgs(['--suite', 'core', '--reset', '--minutes', '45'])).toMatchObject({
      reset: true,
      minutes: 45,
    });
    expect(parseArgs(['--suite', 'smoke'])).toEqual({
      suite: 'smoke',
      retry: 0,
      record: false,
      out: 'out',
      reset: false,
      minutes: 60,
      fontScale: '1.0',
    });
  });

  it.each([
    [[]],
    [['--suite', 'core; id']],
    [['--suite', 'core', '--retry', '2']],
    [['--suite', 'core', '--shard', '2']],
    [['--suite', 'core', '--minutes', '0']],
  ])('refuses %j', (argv) => {
    expect(() => parseArgs(argv)).toThrow(/maestro-run/);
  });
});

describe('the flows of e2e/maestro', () => {
  it('are read with their tags, without the sub-flows of common/ or the workspace file', () => {
    const files = flows.map((f) => f.file);
    expect(files).toContain('launch.yaml');
    expect(files).toContain('auth/sign-in.yaml');
    expect(files.filter((f) => f.startsWith('common/') || f === 'config.yaml')).toEqual([]);
    expect(flows.find((f) => f.file === 'launch.yaml')?.tags).toEqual(['launch', 'smoke']);
    expect(flows.filter((f) => f.tags.includes('core')).length).toBeGreaterThanOrEqual(9);
  });
});

describe('a flow header that cannot be read', () => {
  const folder = (name: string, text: string): string => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-flows-'));
    writeFileSync(join(dir, name), text);
    return dir;
  };

  it.each([
    ['bad.yaml', 'appId: a: b\n---\n- back\n'],
    ['tags.yaml', 'appId: a\ntags: core\n---\n- back\n'],
    ['other.yml', 'appId: a\ntags: [core]\n---\n- back\n'],
  ])('fails the run, so %s never drops out of a suite unnoticed', (name, text) => {
    expect(() => readFlows(folder(name, text))).toThrow(/maestro-run/);
  });
});

describe('what a flow is given', () => {
  // 22:30 UTC on Wed 23 Dec is already Thursday in Beirut.
  const now = new Date('2026-12-23T22:30:00Z');
  // The search finds the seed's T1 (Karim to CST): Rana holds no seat on it and her recent pin is on its way.
  const searcher = (day: string) => ({ PERSONA_USERNAME: 'rana.nassar', SEARCH_DAY: day });

  it('signs the chat flow in as Maya and the search flow in as Rana', () => {
    expect(flowEnv('chat/quick-reply.yaml', now)).toEqual({ PERSONA_USERNAME: 'maya.khoury' });
    expect(flowEnv('find/search-request.yaml', now)).toEqual(searcher('Tomorrow'));
    expect(flowEnv('publish/one-day-to-campus.yaml', now)).toEqual({});
  });

  // e7-02 saves the search it has just made, so it needs the searcher, the day, its switch and a driver.
  it('gives the saved ride flow the searcher, the switch, the scripted driver and the time to hear of it', () => {
    const flow = 'find/saved-search-alert.yaml';
    expect(flowEnv(flow, now)).toEqual(searcher('Tomorrow'));
    expect(flowSql(flow)).toContain("where key = 'features.saved_searches'");
    expect(flowSql(flow)).toContain('after insert on public.saved_searches');
    expect(flowSql(flow)).toContain('update public.trips set created_at = now()');
    expect(flowTimeoutMs(flow)).toBe(900_000);
  });

  // map-01 part 2 and priv-01 search for the same seeded trip as find-01, so the lane can run them too.
  it.each(['map/sheet-heights-results.yaml', 'privacy/location-denied-works.yaml'])(
    'gives %s the searcher and the day, as the search flow',
    (flow) => {
      expect(flowEnv(flow, now)).toEqual(searcher('Tomorrow'));
    },
  );

  it.each([
    'requests/declined.yaml',
    'requests/withdrawn.yaml',
    'requests/expired.yaml',
    'requests/auto-withdraw.yaml',
  ])('%s signs in a second persona, so the browser is cleared between them', (flow) => {
    expect(flowEnv(flow, now)).toEqual({ CLEAR_CHROME: 'yes' });
  });

  it('gives the campus flow both trip days and lets it clear the browser', () => {
    const env = flowEnv('find/campus-separation.yaml', new Date('2026-12-24T08:00:00Z'));
    expect(env).toEqual({
      PERSONA_USERNAME: 'rana.nassar',
      SEARCH_DAY: 'Tomorrow',
      SECOND_DAY: 'Sat,? 26 Dec',
      CLEAR_CHROME: 'yes',
    });
    // A second day is the next that is not a Monday: from Saturday, Sunday then Tuesday.
    expect(
      flowEnv('find/campus-separation.yaml', new Date('2026-12-26T08:00:00Z'))['SECOND_DAY'],
    ).toBe('Tue,? 29 Dec');
  });

  it('gives the flow that signs in and searches three times longer than the others', () => {
    expect(flowTimeoutMs('find/campus-separation.yaml')).toBe(900_000);
    expect(flowTimeoutMs('requests/auto-withdraw.yaml')).toBe(900_000);
    expect(flowTimeoutMs('find/search-request.yaml')).toBe(600_000);
  });

  // No flow can wait out a request's life: the expiry job runs with a later time, after the reset.
  it('runs the expiry job with a later time for the expiry flow alone', () => {
    expect(flowSql('requests/expired.yaml')).toBe(
      "select private.job_expire_requests(now() + interval '3 days');\n",
    );
    expect(flowSql('requests/withdrawn.yaml')).toBeUndefined();
    expect(flowSql('requests/accept-with-warning.yaml')).toBeUndefined();
  });

  // notif-01 needs a trip change in the passenger's inbox, and each attempt starts from a fresh reset, so no earlier
  // flow can leave one there: the driver edits the seed's T1 (Maya rides it) through the app's own RPC.
  it('leaves a trip change in the inbox before the inbox flow', () => {
    const sql = flowSql('notifications/inbox-routes.yaml') ?? '';
    for (const part of [
      'public.update_trip(',
      'karim.haddad@net.demo.usj.test',
      'maya.khoury@net.demo.usj.test',
      'set local role authenticated',
      'raise exception',
    ])
      expect(sql).toContain(part);
  });

  // Extras ship switched off; their flows turn the flag on in the local database, which the next reset undoes.
  it.each([
    ['e1/photo-and-car.yaml', 'features.vehicles'],
    ['e4/double-blind.yaml', 'features.ratings'],
    ['e5/emergency.yaml', 'features.urgence'],
    ['e3/impact-alone.yaml', 'features.impact'],
    ['notifications/types-off.yaml', 'features.notification_preferences'],
  ])('%s runs with %s switched on, after the reset', (flow, key) => {
    expect(flowSql(flow)).toBe(
      `update public.app_settings set value = 'true' where key = '${key}';\n`,
    );
  });

  // e3-01 needs both price switches, the impact one and a driver with a car; the demo seed gives Karim none yet.
  it('switches prices and cars on for the price flow, and gives the driver a car', () => {
    const sql = flowSql('e3/price-lower-free.yaml') ?? '';
    for (const part of [
      "where key in ('features.vehicles', 'features.pricing', 'features.impact')",
      'insert into public.vehicles',
      "where u.email = 'karim.haddad@net.demo.usj.test'",
      "m.slug = 'ademe-kia-picanto-ice-1.2-at-2026'",
      'raise exception',
    ])
      expect(sql).toContain(part);
  });

  it('gives the two-persona rating flow a cleared browser and the longer limit', () => {
    expect(flowEnv('e4/double-blind.yaml', now)).toEqual({ CLEAR_CHROME: 'yes' });
    expect(flowTimeoutMs('e4/double-blind.yaml')).toBe(900_000);
  });

  it('gives the three-sign-in car flow the longer limit', () => {
    expect(flowTimeoutMs('e1/photo-and-car.yaml')).toBe(900_000);
  });

  // find-02 and find-03 need a pin no seed holds: Rana posts it through the app's own RPC, on T1 for the driver who
  // should see her, and on T2 (to CSM, the same day and time as the pin) for the driver who must not.
  it.each([
    ['find/post-pin-invited.yaml', 'a2800000-0000-4000-8000-000000000001'],
    ['find/two-campuses.yaml', 'a2800000-0000-4000-8000-000000000002'],
  ])('posts a CST pin before %s', (file, trip) => {
    const sql = flowSql(file) ?? '';
    for (const part of [
      'public.create_passenger_request(',
      'rana.nassar@net.demo.usj.test',
      "code = 'CST'",
      trip,
      'set local role authenticated',
      'raise exception',
    ])
      expect(sql).toContain(part);
    expect(readFileSync(join(repoRoot, 'e2e/maestro', file), 'utf8')).toContain('  - core');
  });

  // Its passenger half signs in on the same browser.
  it('clears Chrome between the two personas of the invite flow', () => {
    expect(flowEnv('find/post-pin-invited.yaml', new Date('2026-12-26T10:00:00Z'))).toEqual({
      CLEAR_CHROME: 'yes',
    });
    expect(flowTimeoutMs('find/post-pin-invited.yaml')).toBe(900_000);
  });

  // day-01 marks as the driver, then reads the passenger's inbox on the same browser, and waits out the pickup.
  it('gives the absent flow a clean browser and more time', () => {
    expect(flowEnv('tripday/absent.yaml', new Date('2026-12-26T10:00:00Z'))).toEqual({
      CLEAR_CHROME: 'yes',
    });
    expect(flowTimeoutMs('tripday/absent.yaml')).toBe(900_000);
  });

  // find-weekly's "next week's booking" (BUILD-STEPS B37) needs the job to run with a later clock, which no flow can
  // do: the lane gives Rana a weekly seat on Karim's series and runs the materialiser a week ahead.
  it("makes next week's booking before the weekly-seat flow", () => {
    const sql = flowSql('find/weekly-next-week.yaml') ?? '';
    for (const part of [
      'public.series_bookings',
      'rana.nassar@net.demo.usj.test',
      "private.job_materialise_series(now() + interval '7 days')",
      'series_booking_id is not null',
      "window_start_at > now() + interval '7 days'",
      'raise exception',
    ])
      expect(sql).toContain(part);
    const flow = readFileSync(join(repoRoot, 'e2e/maestro/find/weekly-next-week.yaml'), 'utf8');
    expect(flow).toContain('  - core');
    expect(flow).toContain("PERSONA_USERNAME: 'rana.nassar'");
  });

  // The chained demo run (demo script DS-02 to DS-08): the script's Monday and its Wednesday. A Monday that is a seeded
  // holiday takes a one-day trip, since a weekly one skips it.
  it('gives the chained demo flow its days, one-day on a holiday Monday', () => {
    const env = (now: string) => flowEnv('demo/core-scenes.yaml', new Date(now));
    expect(env('2026-12-27T08:00:00Z')).toEqual({
      CLEAR_CHROME: 'yes',
      DEMO_DAY: 'Tomorrow',
      DEMO_WEEKLY: 'no',
      DEMO_WED: 'Wed,? 30 Dec',
    });
    expect(env('2026-12-29T08:00:00Z')).toEqual({
      CLEAR_CHROME: 'yes',
      DEMO_DAY: 'Mon,? 4 Jan',
      DEMO_WEEKLY: 'yes',
      DEMO_WED: 'Tomorrow',
    });
    // Near the seed's own times it cannot tell which Monday or Wednesday the seed took: it refuses in the flow.
    for (const late of ['2026-12-28T05:00:00Z', '2026-12-30T05:00:00Z', '2026-12-29T21:30:00Z'])
      expect(env(late)['DEMO_DAY']).toBe('');
    expect(env('2026-12-28T07:00:00Z')['DEMO_DAY']).toBe('Mon,? 4 Jan');
    expect(flowTimeoutMs('demo/core-scenes.yaml')).toBe(2_400_000);
    const flow = readFileSync(join(repoRoot, 'e2e/maestro/demo/core-scenes.yaml'), 'utf8');
    expect(flow).toContain('  - demo-chain');
    expect(flow).not.toContain('  - core\n');
    // It has run and passed on an emulator, so its scenes count as covered.
    expect([...flow.matchAll(/^ {2}- scene:(DS-\d\d)$/gm)].map((tag) => tag[1])).toEqual(
      ['02', '03', '04', '05', '06', '07', '08'].map((n) => `DS-${n}`),
    );
  });

  // The weekly flow searches a day of Karim's seeded weekly trip (demo-series.json S1, Tuesday to Friday) after
  // T1 and T2, whose one-off trips take those days' places in the series, and that is no seeded holiday. Over the
  // closure that day is past the seven-day horizon (27 Dec below), so the flow is not in the core suite.
  it.each([
    ['2026-08-30T09:00:00Z', 'Thu,? 3 Sept'],
    ['2026-12-10T09:00:00Z', 'Tue,? 15 Dec'],
    ['2026-12-27T09:00:00Z', 'Tue,? 5 Jan'],
    ['2027-01-13T09:00:00Z', 'Tue,? 19 Jan'],
    ['2027-01-17T09:00:00Z', 'Thu,? 21 Jan'],
  ])('searches a day of the weekly trip at %s', (at, day) => {
    expect(flowEnv('find/weekly-request.yaml', new Date(at))).toEqual(searcher(day));
  });

  it('lets the two-persona contest flow clear the browser between them', () => {
    expect(flowEnv('arrival/contest-no-show.yaml', now)).toEqual({ CLEAR_CHROME: 'yes' });
  });

  it.each([
    ['2026-08-30T09:00:00Z', 'Tue,? 1 Sept'],
    ['2026-12-27T09:00:00Z', 'Tue,? 29 Dec'],
  ])('writes a later day as the app does (%s)', (at, day) => {
    expect(flowEnv('find/search-request.yaml', new Date(at))).toEqual(searcher(day));
  });

  // Run 51509266795 searched two days on, a day of the closure with no trip of Karim's to CST: an empty list.
  it.each([
    '2026-12-24T05:00:00Z', // the run's Thursday
    '2026-12-27T09:00:00Z', // a Sunday: tomorrow is a Monday, which the seed's T1 skips
    '2026-12-28T09:00:00Z',
    '2026-08-30T09:00:00Z', // the Sunday before a date written "Sept"
    '2026-10-24T21:30:00Z', // Beirut's Saturday evening again, as the clocks go back
  ])('searches the day of the seed T1 at %s', async (at) => {
    const { demoPlan, beirutDate } = await import('../seed/seed.ts');
    const reset = new Date(at);
    const t1 = demoPlan(reset).trips.find((trip) => trip.key === 'T1');
    const day = flowEnv('find/search-request.yaml', reset)['SEARCH_DAY'] ?? '';
    const tripDay = beirutDate(new Date(t1?.departureAt ?? 0));
    const days = Math.round((Date.parse(tripDay) - Date.parse(beirutDate(reset))) / 86_400_000);
    if (days === 1) expect(day).toBe('Tomorrow');
    else {
      const written = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(new Date(`${tripDay}T12:00:00Z`));
      // Android writes "Tue, 29 Dec" and Node "Tue 29 Dec": Maestro matches the text as a regex.
      expect(day.replace(',?', '')).toBe(written.replace(',', ''));
      expect(day).toContain(',? ');
    }
  });
});

describe('e7-02 and the seed', () => {
  // A saved ride's window is the half hour that ends at the searched arrival time (find/saved-search.ts), and the
  // matching job takes only a trip promised inside it. The search itself is wider, so results alone prove nothing.
  it('saves a window that holds the arrival of the seed T1', async () => {
    const flow = readFileSync(join(repoRoot, 'e2e/maestro/find/saved-search-alert.yaml'), 'utf8');
    const asked = /ARRIVE_HOUR: '(\d\d)'\n\s+ARRIVE_MINUTE: '(\d\d)'/u.exec(flow);
    const end = Number(asked?.[1]) * 60 + Number(asked?.[2]);
    const { demoPlan } = await import('../seed/seed.ts');
    const t1 = demoPlan(new Date('2026-12-28T09:00:00Z')).trips.find((trip) => trip.key === 'T1');
    const [hour, minute] = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Beirut',
      hour: '2-digit',
      minute: '2-digit',
    })
      .format(new Date(t1?.latestArrivalAt ?? 0))
      .split(':')
      .map(Number);
    const arrives = (hour ?? 0) * 60 + (minute ?? 0);
    expect(arrives).toBeGreaterThanOrEqual(end - 30);
    expect(arrives).toBeLessThanOrEqual(end);
  });
});

describe('the font scale of the device', () => {
  it('is 1.0 unless the run names another, which the runner puts back after the large-text flow', () => {
    expect(parseArgs(['--suite', 'core']).fontScale).toBe('1.0');
    expect(parseArgs(['--suite', 'core', '--font-scale', '2.0']).fontScale).toBe('2.0');
    expect(() => parseArgs(['--suite', 'core', '--font-scale', 'big'])).toThrow(/maestro-run/);
  });
});

describe('the browser between attempts', () => {
  it('is cleared, or Keycloak keeps the last persona and refuses the next', () => {
    expect(CLEAR_BROWSER).toEqual(['shell', 'pm', 'clear', 'com.android.chrome']);
  });
});

describe('recording', () => {
  it('films in consecutive three-minute parts until it is told to stop', () => {
    const script = recordScript('/sdcard/rec/a-1');
    expect(script).toContain('for part in 1 2 3 4');
    expect(script).toContain('[ -e /sdcard/rec/a-1/stop ] && break');
    expect(script).toContain('screenrecord --time-limit 180 /sdcard/rec/a-1/part-$part.mp4');
  });
});

describe('the quarantine list (09 §4.11)', () => {
  const entry = (name: string): string => `  - { flow: ${name}, issue: 12, date: '2026-12-23' }\n`;

  it('is empty on main', () => {
    const text = readFileSync(join(repoRoot, 'e2e/maestro/quarantine.yaml'), 'utf8');
    expect(parseQuarantine(text, flows)).toEqual([]);
  });

  it('takes at most two entries, each a flow that exists with its issue and date', () => {
    const two = `quarantine:\n${entry('launch.yaml')}${entry('auth/sign-in.yaml')}`;
    expect(parseQuarantine(two, flows)).toHaveLength(2);
    expect(() => parseQuarantine(`${two}${entry('arrival/arrived-wrap-up.yaml')}`, flows)).toThrow(
      /at most 2/,
    );
    expect(() => parseQuarantine(`quarantine:\n${entry('gone.yaml')}`, flows)).toThrow(/gone/);
    expect(() => parseQuarantine('quarantine:\n  - { flow: launch.yaml }\n', flows)).toThrow();
    expect(() => parseQuarantine('quarantined: []\n', flows)).toThrow();
  });
});

describe("Maestro's own workspace file", () => {
  it('lists the top folder flow by flow, so Maestro never reads quarantine.yaml as a flow', () => {
    const { flows: listed } = parse(
      readFileSync(join(repoRoot, 'e2e/maestro/config.yaml'), 'utf8'),
    ) as { flows: string[] };
    expect(listed).not.toContain('*');
    for (const { file } of flows)
      expect(
        listed.some((l) => l === file || l === `${file.split('/')[0] ?? ''}/*`),
        file,
      ).toBe(true);
  });
});

describe('a run', () => {
  it('runs the flows tagged with the suite, once each when they pass', () => {
    const { outcome, calls } = run();
    expect(calls).toEqual(['a/one.yaml#1', 'b/two.yaml#1']);
    expect(outcome).toMatchObject({ exitCode: 0, failed: [], flaky: [] });
  });

  it('retries a failed flow once: a pass then is flaky, not failed', () => {
    const { outcome, calls } = run({ 'a/one.yaml': [false, true] });
    expect(calls).toEqual(['a/one.yaml#1', 'a/one.yaml#2', 'b/two.yaml#1']);
    expect(outcome).toMatchObject({ exitCode: 0, failed: [], flaky: ['a/one.yaml'] });
  });

  it('fails the run for a flow that fails twice, and still runs the rest', () => {
    const { outcome, calls } = run({ 'a/one.yaml': [false, false] });
    expect(calls).toHaveLength(3);
    expect(outcome).toMatchObject({ exitCode: 1, failed: ['a/one.yaml'], flaky: [] });
  });

  it('runs and reports a quarantined flow without failing for it', () => {
    const { outcome } = run({ 'a/one.yaml': [false] }, { retry: 0, quarantine: ['a/one.yaml'] });
    expect(outcome).toMatchObject({
      exitCode: 0,
      failed: [],
      quarantined: ['a/one.yaml'],
    });
  });

  it('stops at its deadline and fails, naming what did not run', () => {
    let left = 1;
    const seen: string[] = [];
    const outcome = runSuite({
      flows: SUITE,
      suite: 'core',
      retry: 0,
      quarantine: [],
      attempt: () => true,
      timeIsUp: () => left-- === 0,
      report: (o) => seen.push(o.passed.join()),
    });
    expect(outcome).toMatchObject({ exitCode: 1, passed: ['a/one.yaml'], notRun: ['b/two.yaml'] });
    expect(seen[0]).toBe('a/one.yaml');
  });

  it('does not start a second run once the deadline has passed', () => {
    let asked = 0;
    const runs: number[] = [];
    const outcome = runSuite({
      flows: SUITE.slice(0, 1),
      suite: 'core',
      retry: 1,
      quarantine: [],
      attempt: (_file, number) => {
        runs.push(number);
        return false;
      },
      timeIsUp: () => asked++ > 0,
    });
    expect(runs).toEqual([1]);
    expect(outcome).toMatchObject({ exitCode: 1, failed: ['a/one.yaml'] });
  });

  it('fails when no flow carries the suite tag, so an empty run is never green', () => {
    expect(() =>
      runSuite({ flows: SUITE, suite: 'nothing', retry: 0, quarantine: [], attempt: () => true }),
    ).toThrow(/no flow/);
  });
});

describe('the two parts of a run, side by side (B21)', () => {
  const real = readFlows(join(repoRoot, 'e2e/maestro'));
  const core = real.filter((f) => f.tags.includes('core'));
  const part = (n: number) => partFlows(core, { number: n, of: 2 }).map((f) => f.file);
  const first = ['trips/edit-notifies-free-cancel.yaml', 'trips/late-passenger-cancel.yaml'];

  it('runs every core flow exactly once across the two parts', () => {
    const both = [...part(1), ...part(2)];
    expect(both.sort()).toEqual(core.map((f) => f.file).sort());
    expect(new Set(both).size).toBe(both.length);
    expect(Math.abs(part(1).length - part(2).length)).toBeLessThanOrEqual(1);
  });

  it('starts each part with one of the two flows the last run never reached', () => {
    expect([part(1)[0], part(2)[0]]).toEqual(first);
  });

  it('names the part on the command line, and runs all without it', () => {
    expect(parseArgs(['--suite', 'core', '--part', '2/2']).part).toEqual({ number: 2, of: 2 });
    expect(parseArgs(['--suite', 'core']).part).toBeUndefined();
    for (const bad of ['0/2', '3/2', '1', '1/0', 'a/2'])
      expect(() => parseArgs(['--suite', 'core', '--part', bad])).toThrow(/maestro-run/);
  });

  it('runs only the flows of its part', () => {
    const flows = ['a.yaml', 'b.yaml', 'c.yaml'].map((file) => ({ file, tags: ['core'] }));
    const ran: string[] = [];
    runSuite({
      flows,
      suite: 'core',
      retry: 0,
      quarantine: [],
      part: { number: 2, of: 2 },
      attempt: (file) => ran.push(file) > 0,
    });
    expect(ran).toEqual(['b.yaml']);
  });

  it('passes a part with nothing to run when the suite has fewer flows than parts, and still fails an unknown tag', () => {
    const flows = [{ file: 'a.yaml', tags: ['smoke'] }];
    const one = (suite: string) =>
      runSuite({
        flows,
        suite,
        retry: 0,
        quarantine: [],
        part: { number: 2, of: 2 },
        attempt: () => false,
      });
    expect(one('smoke')).toMatchObject({ exitCode: 0, passed: [], failed: [], notRun: [] });
    expect(() => one('nothing')).toThrow(/no flow is tagged nothing/);
  });
});

describe('the map of a run with no tile server', () => {
  it('is named on the command line, and only the test map is taken', () => {
    expect(parseArgs(['--suite', 'core', '--map', 'test']).map).toBe('test');
    expect(parseArgs(['--suite', 'core']).map).toBeUndefined();
    for (const other of ['self', 'openfreemap'])
      expect(() => parseArgs(['--suite', 'core', '--map', other])).toThrow(/maestro-run/);
  });

  it('points the local database, and only it, at the test map on this machine', () => {
    expect(MAP_SETTING_ARGS.slice(0, -1)).toEqual([
      'exec',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
    ]);
    const sql = MAP_SETTING_ARGS.at(-1) ?? '';
    for (const [key, value] of [
      ['map.tiles_url', 'pmtiles://http://127.0.0.1:8091/test.pmtiles'],
      ['map.glyphs_url', 'http://127.0.0.1:8091/fonts'],
      ['map.sprite_url', 'http://127.0.0.1:8091/sprite'],
    ])
      expect(sql).toContain(`set value = '"${String(value)}"' where key = '${String(key)}'`);
    expect(sql).toContain(`set value = '"self"' where key = 'map.tiles_source'`);
  });

  it('leaves a flow tagged nomap with no map, so "Map unavailable" stays covered', () => {
    expect(wantsMap({ file: 'a.yaml', tags: ['core'] }, 'test')).toBe(true);
    expect(wantsMap({ file: 'b.yaml', tags: ['core', 'nomap'] }, 'test')).toBe(false);
    expect(wantsMap({ file: 'a.yaml', tags: ['core'] }, undefined)).toBe(false);
  });
});

describe('the reset before each flow', () => {
  it("dates today's trip 220 s ahead, as the flows' steps expect, whatever the demo uses", () => {
    expect(RESET_ARGS.slice(-4)).toEqual(['--target', 'local', '--today-in', '220']);
    expect(resetArgs('tripday/absent.yaml')).toEqual(RESET_ARGS);
  });

  // The chained demo run reaches today's trip many minutes in: it must not have closed by then (planned arrival
  // plus 5 min), and Arrived needs its departure to have passed.
  it("dates today's trip 600 s ahead for the chained demo run", () => {
    expect(resetArgs('demo/core-scenes.yaml')).toEqual([...RESET_ARGS.slice(0, -1), '600']);
  });
});

// The two flows run by hand (tagged manual) need a setup the usual reset and limit do not give (their headers).
describe('the flows that wait on the clock', () => {
  it('dates the late-arrival demo back, so its trip has left and its promise has passed', () => {
    expect(resetArgs('tripday/late-arrival.yaml')).toEqual([
      ...RESET_ARGS.slice(0, -2),
      '--ago',
      '67',
    ]);
  });

  // Dated back, the trip is already past the auto-close's moment: a tick before Arrived would close it, with no mark.
  it('stops the auto-close for it, until a later reset', () => {
    expect(flowSql('tripday/late-arrival.yaml')).toBe("select cron.unschedule('auto-close');\n");
    expect(flowSql('tripday/geofence-arrival.yaml')).toBeUndefined();
  });

  // About 27 minutes: the server takes no geofence arrival before half the leg, and the flow waits up to 28.
  it('gives the geofence arrival the time its header says it takes', () => {
    expect(flowTimeoutMs('tripday/geofence-arrival.yaml')).toBe(2_100_000);
  });
});

describe('sceneVideos (the demo wants one green video per scene, B111)', () => {
  it('names a folder for each scene the passing flow is tagged with', () => {
    const tagged = flow('tripday/board-by-code.yaml', 'core', 'scene:DS-07');
    expect(sceneVideos(tagged, 'tripday-board-by-code-2')).toEqual([
      'scenes/DS-07/tripday-board-by-code-2',
    ]);
  });

  // The recording stops after 12 minutes (recordScript) and the chain takes 17 to 20: a copy under DS-08 would be a
  // green clip that does not show it. The single-scene flows give each scene's clip.
  it('keeps nothing for the chained demo run, whose film stops before its last scenes', () => {
    const chain = flow('demo/core-scenes.yaml', 'demo-chain', 'scene:DS-08');
    expect(sceneVideos(chain, 'demo-core-scenes-1')).toEqual([]);
  });

  it('keeps nothing for a flow of no scene', () => {
    expect(sceneVideos(flow('launch.yaml', 'core'), 'launch-1')).toEqual([]);
  });
});
