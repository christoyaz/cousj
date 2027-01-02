// The Android tour's own logic, without a device: its plan names real boards, a node is found in a dump, the
// screen's size and bars are read, and the page lists every board, shot or not.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  createTour,
  findNode,
  parseDisplay,
  renderPage,
  unreached,
  type Device,
} from './android-tour.ts';
import { NOT_WALKED, PLAN } from './android-tour-plan.ts';
import { parseDump } from './layout-check.ts';

const boards = readdirSync(join(repoRoot, 'docs/design/screens'))
  .filter((file) => file.endsWith('-android.png'))
  .map((file) => file.slice(0, -'-android.png'.length));
const stops = PLAN.flatMap((walk) => [...(walk.welcome ? [walk.welcome] : []), ...walk.stops]);

describe('the plan', () => {
  it('names only boards that exist', () => {
    const named = [...stops.flatMap((s) => s.board ?? []), ...Object.keys(NOT_WALKED)];
    expect(named.filter((board) => !boards.includes(board))).toEqual([]);
  });

  it('names each screen once', () => {
    const names = stops.map((s) => s.name);
    expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
  });

  it('runs only flows that exist', () => {
    const flows = stops
      .flatMap((s) => s.steps)
      .flatMap((step) => ('flow' in step ? step.flow : []));
    expect(
      [...flows, 'tour-sign-in.yaml'].filter(
        (flow) => !existsSync(join(repoRoot, 'e2e/maestro/common', flow)),
      ),
    ).toEqual([]);
  });
});

const dump =
  '<hierarchy rotation="0"><node resource-id="" text="" content-desc="" bounds="[0,0][100,100]">' +
  '<node resource-id="trips.row.1" text="" content-desc="Karim Haddad, today" bounds="[0,10][100,50]" />' +
  '<node resource-id="" text="Not now" content-desc="" bounds="[0,60][100,90]" /></node></hierarchy>';

describe('findNode', () => {
  it('matches a whole resource-id, or a whole text or description', () => {
    const roots = parseDump(dump);
    expect(findNode(roots, { id: 'trips\\.row\\..*' })?.box.y1).toBe(10);
    expect(findNode(roots, { said: 'Not now' })?.box.y1).toBe(60);
    expect(findNode(roots, { said: 'Karim Haddad.*' })?.box.y1).toBe(10);
    expect(findNode(roots, { id: 'trips' })).toBeUndefined();
  });
});

describe('parseDisplay', () => {
  it('reads the override size and density, and the bars of API 34', () => {
    expect(
      parseDisplay(
        'Physical size: 1080x2400\nOverride size: 720x1600',
        'Physical density: 420\nOverride density: 320',
        'InsetsSource id=1 type=statusBars frame=[0,0][720,48] visible=true\n' +
          'InsetsSource id=2 type=navigationBars frame=[0,1504][720,1600] visible=true',
      ),
    ).toEqual({
      display: { width: 720, height: 1600, density: 320, top: 48, bottom: 96 },
      guessed: false,
    });
  });

  it('reads API 30, and says so when it has to guess the bars', () => {
    expect(
      parseDisplay(
        'Physical size: 1080x2400',
        'Physical density: 440',
        'InsetsSource type=ITYPE_STATUS_BAR frame=[0,0][1080,66] visible=true\n' +
          'InsetsSource type=ITYPE_NAVIGATION_BAR frame=[0,2268][1080,2400] visible=true',
      ).display,
    ).toMatchObject({ top: 66, bottom: 132 });
    const guess = parseDisplay('Physical size: 1080x2400', 'Physical density: 480', '');
    expect(guess).toMatchObject({ guessed: true, display: { top: 72, bottom: 144 } });
  });

  it('fails when the size cannot be read', () => {
    expect(() => parseDisplay('', 'Physical density: 420', '')).toThrow('size');
  });
});

describe('the report', () => {
  const shots = [
    {
      name: 'welcome',
      board: 'M02-default',
      stable: false,
      findings: [{ kind: 'cut' as const, node: 'text "<b>"', box: { x1: 0, y1: 0, x2: 1, y2: 1 } }],
      accepted: 0,
    },
  ];

  it('lists every board that has no picture, with a reason', () => {
    const missing = unreached(['M02-default', 'M01-splash', 'M99-new'], shots, [
      { name: 'x', board: undefined, why: 'not on screen' },
    ]);
    expect(missing).toEqual([
      { board: 'M01-splash', why: 'shows for under a second while the app starts' },
      { board: 'M99-new', why: 'no step written yet' },
    ]);
  });

  it('gives the failed stop as the reason', () => {
    expect(
      unreached(['M02-default'], [], [{ name: 'welcome', board: 'M02-default', why: 'no button' }]),
    ).toEqual([{ board: 'M02-default', why: 'the tour stopped at welcome: no button' }]);
  });

  it('escapes what the screen says', () => {
    const page = renderPage('API 34', shots, [], []);
    expect(page).toContain('text &quot;&lt;b&gt;&quot;');
    expect(page).not.toContain('<b>"');
    expect(page).toContain('unstable');
    expect(page).toContain('boards/M02-default-android.png');
  });
});

// A scripted emulator: one dump per screen, and what a tap, a link or Back leads to.
interface Fake {
  screens: Record<string, string>;
  start: string;
  taps?: Record<string, string>;
  links?: Record<string, string>;
  back?: Record<string, string>;
  flows?: Record<string, string | false>;
  /** Screens whose two pictures never match. */
  moving?: string[];
}

function fake(script: Fake) {
  let at = script.start;
  let clock = 0;
  let frame = 0;
  const saved: string[] = [];
  const done: string[] = [];
  const said: string[] = [];
  const device: Device = {
    shell: (...args) => {
      const [first, second] = args;
      if (first === 'cat') return script.screens[at] ?? '';
      if (first === 'input' && second === 'tap') {
        const key = `${at}:${String(args[2])},${String(args[3])}`;
        done.push(key);
        at = script.taps?.[key] ?? at;
      }
      if (first === 'input' && second === 'keyevent') at = script.back?.[at] ?? at;
      if (first === 'input' && second === 'swipe') done.push('swipe');
      if (first === 'am' && second === 'start') at = script.links?.[String(args[6])] ?? at;
      if (first === 'monkey') at = 'launcher';
      return '';
    },
    screencap: () => Buffer.from(script.moving?.includes(at) ? String(frame++) : at),
    pause: (ms) => {
      clock += ms;
    },
    now: () => clock,
    flow: (file) => {
      const to = script.flows?.[file];
      if (to === false) return false;
      at = to ?? at;
      return true;
    },
    save: (path) => {
      saved.push(path);
    },
    say: (line) => {
      said.push(line);
    },
  };
  return { device, saved, done, said };
}

const node = (id: string, x: number, said = ''): string =>
  `<node resource-id="${id}" text="${said}" content-desc="" package="app.cousj.dev" clickable="true" ` +
  `bounds="[${String(x)},200][${String(x + 200)},400]" />`;
const page = (...nodes: string[]): string =>
  `<hierarchy><node resource-id="" package="app.cousj.dev" bounds="[0,0][1080,2400]">${nodes.join('')}</node></hierarchy>`;
const DISPLAY = { width: 1080, height: 2400, density: 420, top: 128, bottom: 126 };
const HOME = page(node('home.bell', 100), node('tabs.trips', 400), node('tabs.home', 700));

describe('a walk', () => {
  const screens = {
    welcome: page(node('welcome.signIn', 100)),
    home: HOME,
    trips: page(node('trips.row.1', 100), node('tabs.home', 700)),
    trip: page(node('trip.action', 100), node('trip.action-primary', 400, 'Request')),
    sheet: page(node('trip.request.sheet', 100)),
    settings: page(node('settings', 100)),
    launcher:
      '<hierarchy><node resource-id="" package="launcher" bounds="[0,0][1,1]" /></hierarchy>',
  };

  it('goes by taps and links, takes the button of an action bar and goes back Home', () => {
    const { device, saved } = fake({
      screens,
      start: 'welcome',
      flows: { 'common/tour-sign-in.yaml': 'home', 'common/x.yaml': 'home' },
      taps: {
        'home:500,300': 'trips',
        'trips:200,300': 'trip',
        'trip:500,300': 'sheet',
        'trips:800,300': 'home',
      },
      links: { "'cousj-dev://settings'": 'settings' },
      back: { sheet: 'trips', settings: 'home' },
    });
    const tour = createTour(device, DISPLAY, []);
    tour.walk(
      {
        persona: 'karim.haddad',
        welcome: { name: 'welcome', from: 'here', steps: [], expect: 'welcome\\.signIn' },
        stops: [
          {
            name: 'request',
            from: 'home',
            steps: [
              { tap: 'tabs\\.trips' },
              { tap: 'trips\\.row\\..*' },
              { ifThere: 'Never' },
              { tap: 'trip\\.action' },
              { wait: 'trip\\.request\\.sheet' },
            ],
            expect: 'trip\\.request\\.sheet',
          },
          {
            name: 'settings',
            from: 'home',
            steps: [{ flow: 'x.yaml' }, { link: 'settings' }],
            expect: 'settings',
          },
          { name: 'after', from: 'here', steps: [{ back: true }], expect: 'home\\.bell' },
        ],
      },
      () => undefined,
    );
    expect(tour.misses).toEqual([]);
    expect(tour.shots.map((s) => [s.name, s.stable])).toEqual([
      ['welcome', true],
      ['request', true],
      ['settings', true],
      ['after', true],
    ]);
    expect(saved).toContain('dumps/request.xml');
  });

  it('says what it could not reach, and skips what followed on from it', () => {
    const { device, done, saved, said } = fake({
      screens,
      start: 'home',
      moving: ['home'],
      flows: { 'common/broken.yaml': false },
    });
    const tour = createTour(device, DISPLAY, []);
    tour.walk(
      {
        persona: 'rana.nassar',
        stops: [
          { name: 'moving', from: 'home', steps: [], expect: 'home\\.bell' },
          { name: 'no-node', from: 'home', steps: [{ say: 'Gone' }], expect: 'home\\.bell' },
          { name: 'next', from: 'here', steps: [], expect: 'home\\.bell' },
          { name: 'no-flow', from: 'home', steps: [{ flow: 'broken.yaml' }], expect: 'x' },
          { name: 'no-wait', from: 'home', steps: [{ wait: 'gone' }], expect: 'x' },
          { name: 'wrong', from: 'home', steps: [], expect: 'x' },
        ],
      },
      () => undefined,
    );
    expect(tour.shots).toMatchObject([{ name: 'moving', stable: false }]);
    expect(tour.misses.map((m) => [m.name, m.why])).toEqual([
      ['no-node', 'Gone was not on screen'],
      ['next', 'the screen before was not reached'],
      ['no-flow', 'the flow broken.yaml failed'],
      ['no-wait', 'gone never showed'],
      ['wrong', 'x is not on screen'],
    ]);
    expect(done).toContain('swipe');
    expect(said).toContain('  on screen: home.bell; tabs.trips; tabs.home');
    expect(saved).toContain('shots/missed-wrong.png');
  });

  it('opens the app again when Back has left it, and gives up when Home never shows', () => {
    const { device } = fake({ screens, start: 'launcher' });
    const tour = createTour(device, DISPLAY, []);
    const stop = { name: 'home', from: 'home' as const, steps: [], expect: 'home\\.bell' };
    tour.walk({ persona: 'a', stops: [stop] }, () => undefined);
    expect(tour.misses[0]?.why).toBe('could not get back to Home');
  });

  it('skips the whole walk when the app or the sign-in fails', () => {
    const { device } = fake({
      screens,
      start: 'home',
      flows: { 'common/tour-sign-in.yaml': false },
    });
    const tour = createTour(device, DISPLAY, []);
    const stop = (name: string) => ({ name, from: 'home' as const, steps: [], expect: 'x' });
    tour.walk(
      { persona: 'a', welcome: stop('w'), stops: [stop('s')] },
      () => 'the app did not start',
    );
    tour.walk({ persona: 'b', stops: [stop('t')] }, () => undefined);
    expect(tour.misses.map((m) => [m.name, m.why])).toEqual([
      ['w', 'the app did not start'],
      ['s', 'the app did not start'],
      ['t', 'the sign-in failed'],
    ]);
  });
});
