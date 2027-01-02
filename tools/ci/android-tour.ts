// The Android tour (.github/workflows/android-tour.yml): on a booted emulator with the local stack and the dev
// server up, Maestro signs a demo member in, then adb opens each screen of android-tour-plan.ts by link or by
// taps and saves a picture, a uiautomator dump and a second picture. Two pictures that differ are taken again;
// a screen that never holds still is marked unstable. layout-check.ts reads each dump. It writes <out>/tour.html
// (each picture beside its board, and the boards not reached), <out>/findings.json, shots/ and boards/, and
// prints the findings. It only reports: it fails only when no screen at all was photographed.
// Usage: node tools/ci/android-tour.ts --out <folder> --label <size> [--extras <name>,<name>]
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { repoRoot } from '../checks/lib/repo.ts';
import { psql } from '../security/db.ts';
import { NOT_WALKED, PLAN, type Step, type Stop, type Walk } from './android-tour-plan.ts';
import { installMaestro, MAESTRO, maestroEnv } from './ios-sim-run.ts';
import {
  applyAccepted,
  checkLayout,
  nameOf,
  parseAccepted,
  parseDump,
  type Accepted,
  type Display,
  type Finding,
  type UiNode,
} from './layout-check.ts';
import { CLEAR_BROWSER, MAP_SETTING_ARGS, RESET_ARGS, switchSql } from './maestro-run.ts';

const APP = 'app.cousj.dev';
const SCHEME = 'cousj-dev';
const FORWARDED = ['8081', '54321', '8080', '8091'];
const DEV_SERVER = `${SCHEME}://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081`;

export interface Selector {
  id?: string;
  said?: string;
}

/** The first node, in the dump's order, whose id (or text or description) matches the whole pattern. */
export function findNode(roots: readonly UiNode[], want: Selector): UiNode | undefined {
  const whole = (pattern: string, value: string): boolean =>
    new RegExp(`^(?:${pattern})$`, 's').test(value);
  for (const node of roots) {
    if (want.id !== undefined && whole(want.id, node.id)) return node;
    if (want.said !== undefined && [node.text, node.desc].some((v) => whole(want.said ?? '', v)))
      return node;
    const inner = findNode(node.children, want);
    if (inner !== undefined) return inner;
  }
  return undefined;
}

/** From `wm size`, `wm density` and `dumpsys window`. The bars are guessed (24 and 48 dp) when not listed. */
export function parseDisplay(
  size: string,
  density: string,
  windows: string,
): { display: Display; guessed: boolean } {
  const last = (text: string, pattern: RegExp): RegExpMatchArray | undefined =>
    [...text.matchAll(pattern)].at(-1);
  const sized = last(size, /size: (\d+)x(\d+)/g);
  const dpi = Number(last(density, /density: (\d+)/g)?.[1]);
  if (sized === undefined || !dpi) throw new Error('android-tour: no screen size or density');
  const width = Number(sized[1]);
  const height = Number(sized[2]);
  const bar = (type: string): [number, number] | undefined => {
    const found = new RegExp(
      `InsetsSource[^\\n]*?type=(?:${type})[^\\n]*?[Ff]rame=\\[\\d+,(\\d+)\\]\\[\\d+,(\\d+)\\]`,
    ).exec(windows);
    return found === null ? undefined : [Number(found[1]), Number(found[2])];
  };
  const status = bar('statusBars|ITYPE_STATUS_BAR');
  const navigation = bar('navigationBars|ITYPE_NAVIGATION_BAR');
  return {
    display: {
      width,
      height,
      density: dpi,
      top: status?.[1] ?? Math.round((24 * dpi) / 160),
      bottom: navigation ? height - navigation[0] : Math.round((48 * dpi) / 160),
    },
    guessed: status === undefined || navigation === undefined,
  };
}

export interface Shot {
  name: string;
  board?: string | undefined;
  stable: boolean;
  findings: Finding[];
  accepted: number;
}

export interface Miss {
  name: string;
  board?: string | undefined;
  why: string;
}

/** Every board with no picture, and why. */
export function unreached(
  boards: readonly string[],
  shots: readonly Shot[],
  misses: readonly Miss[],
): { board: string; why: string }[] {
  return boards
    .filter((board) => !shots.some((s) => s.board === board))
    .map((board) => {
      const miss = misses.find((m) => m.board === board);
      return {
        board,
        why: miss
          ? `the tour stopped at ${miss.name}: ${miss.why}`
          : (NOT_WALKED[board] ?? 'no step written yet'),
      };
    });
}

const escape = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export function findingLine(f: Finding): string {
  const { x1, y1, x2, y2 } = f.box;
  const at = `at ${String(x1)},${String(y1)}-${String(x2)},${String(y2)}`;
  return [f.kind, f.node, f.other === undefined ? '' : `with ${f.other}`, f.detail ?? '', at]
    .filter(Boolean)
    .join(' | ');
}

export function renderPage(
  label: string,
  shots: readonly Shot[],
  missing: readonly { board: string; why: string }[],
  notes: readonly string[],
): string {
  const picture = (src: string): string => `<img loading="lazy" width="320" src="${src}">`;
  const sections = shots.map(
    (s) =>
      `<h2 id="${s.name}">${s.name}${s.stable ? '' : ' (unstable)'}</h2>` +
      `<div class="pair">${picture(`shots/${s.name}.png`)}` +
      (s.board === undefined
        ? '<p>No Android board.</p>'
        : picture(`boards/${s.board}-android.png`)) +
      `</div><ul>${s.findings.map((f) => `<li>${escape(findingLine(f))}</li>`).join('')}</ul>` +
      `<p>${String(s.findings.length)} open, ${String(s.accepted)} accepted.</p>`,
  );
  return (
    '<!doctype html><meta charset="utf-8"><title>Android tour</title>' +
    '<style>body{font-family:sans-serif}.pair{display:flex;gap:16px;align-items:flex-start}img{border:1px solid #999}</style>' +
    `<h1>Android tour, ${escape(label)}</h1><p>Left: the emulator. Right: the board. The emulator draws map markers wrongly; do not judge maps here.</p>` +
    `<ul>${notes.map((n) => `<li>${escape(n)}</li>`).join('')}</ul>${sections.join('')}` +
    `<h2>Boards not reached (${String(missing.length)})</h2><table>` +
    `${missing.map((m) => `<tr><td>${m.board}</td><td>${escape(m.why)}</td></tr>`).join('')}</table>`
  );
}

/** What the tour asks of the emulator: main() gives it adb and Maestro, a test gives it a script. */
export interface Device {
  /** `adb shell <args>`, its output. */
  shell: (...args: string[]) => string;
  screencap: () => Buffer;
  pause: (ms: number) => void;
  now: () => number;
  /** Runs a Maestro flow of e2e/maestro; true when it passed. */
  flow: (file: string, env?: Record<string, string>) => boolean;
  /** Writes a file of the run, by its path below <out>. */
  save: (path: string, data: string | Buffer) => void;
  say: (line: string) => void;
}

export function createTour(device: Device, display: Display, accepted: readonly Accepted[]) {
  const shots: Shot[] = [];
  const misses: Miss[] = [];
  const { shell, pause, say } = device;

  const dumpXml = (): string => {
    // Removed first: a dump that fails must not leave the last one to be read.
    shell('rm', '-f', '/sdcard/tour.xml');
    shell('uiautomator', 'dump', '/sdcard/tour.xml');
    return shell('cat', '/sdcard/tour.xml');
  };
  const onScreen = (want: Selector): UiNode | undefined => findNode(parseDump(dumpXml()), want);

  const waitFor = (want: Selector, ms = 30_000): UiNode | undefined => {
    const until = device.now() + ms;
    do {
      const node = onScreen(want);
      if (node !== undefined) return node;
      pause(1000);
    } while (device.now() < until);
    return undefined;
  };

  const tapNode = (node: UiNode): void => {
    const { x1, y1, x2, y2 } = node.box;
    shell('input', 'tap', String(Math.round((x1 + x2) / 2)), String(Math.round((y1 + y2) / 2)));
    pause(1500);
  };

  const openLink = (url: string): void => {
    // Quoted for the device's shell: a `?` or `&` of the link is its own.
    shell('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', `'${url}'`, APP);
    pause(2000);
  };

  const back = (): void => {
    shell('input', 'keyevent', 'KEYCODE_BACK');
    pause(1500);
  };

  /** Home, by the tab bar, going back as far as needed; the app is opened again if back left it. */
  const goHome = (): boolean => {
    for (let i = 0; i < 10; i++) {
      const roots = parseDump(dumpXml());
      if (findNode(roots, { id: 'home\\.bell' })) return true;
      const home = findNode(roots, { id: 'tabs\\.home' });
      if (home) tapNode(home);
      else if (roots.some((n) => n.pkg === APP)) back();
      else {
        shell('monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1');
        pause(5000);
        if (onScreen({ said: 'DEVELOPMENT SERVERS' })) openLink(DEV_SERVER);
        waitFor({ id: 'home\\.bell' });
      }
    }
    return false;
  };

  const photograph = (stop: Stop): void => {
    let picture: Buffer = Buffer.alloc(0);
    let xml = '';
    let stable = false;
    for (let attempt = 0; attempt < 3 && !stable; attempt++) {
      if (attempt > 0) pause(3000);
      picture = device.screencap();
      xml = dumpXml();
      stable = picture.equals(device.screencap());
    }
    device.save(`shots/${stop.name}.png`, picture);
    device.save(`dumps/${stop.name}.xml`, xml);
    const split = applyAccepted(checkLayout(xml, display), stop.name, accepted);
    shots.push({
      name: stop.name,
      board: stop.board,
      stable,
      findings: split.open,
      accepted: split.accepted.length,
    });
    say(`${stop.name}: ${String(split.open.length)} findings${stable ? '' : ', unstable'}`);
    for (const finding of split.open) say(`  ${findingLine(finding)}`);
  };

  /** Why the step could not be done, or undefined. */
  const take = (step: Step): string | undefined => {
    if ('link' in step) openLink(`${SCHEME}://${step.link}`);
    else if ('back' in step) back();
    else if ('flow' in step) {
      if (!device.flow(`common/${step.flow}`)) return `the flow ${step.flow} failed`;
    } else if ('wait' in step) {
      if (!waitFor({ id: step.wait })) return `${step.wait} never showed`;
    } else if ('ifThere' in step) {
      const node = waitFor({ said: step.ifThere }, 4000);
      if (node) tapNode(node);
    } else {
      const want = 'tap' in step ? { id: step.tap } : { said: step.say };
      // An action bar's testID is its strip; the button in it is `<id>-primary`.
      const button = 'tap' in step ? onScreen({ id: `(?:${step.tap})-primary` }) : undefined;
      let node = button ?? waitFor(want, 10_000);
      // Below the fold: swipe up a few times.
      for (let i = 0; i < 3 && !node; i++) {
        const x = String(Math.round(display.width / 2));
        const from = String(Math.round(display.height * 0.75));
        const to = String(Math.round(display.height * 0.4));
        shell('input', 'swipe', x, from, x, to, '300');
        node = waitFor(want, 3000);
      }
      if (!node) return `${Object.values(want)[0] ?? ''} was not on screen`;
      tapNode(node);
    }
    return undefined;
  };

  const onScreenNames = (): string[] => {
    const names = new Set<string>();
    const walkNodes = (nodes: readonly UiNode[]): void => {
      for (const n of nodes) {
        if (n.id !== '' || n.text !== '' || n.desc !== '') names.add(nameOf(n));
        if (n.id === '' && n.desc !== '') names.add(`desc "${n.desc.slice(0, 60)}"`);
        walkNodes(n.children);
      }
    };
    walkNodes(parseDump(dumpXml()));
    return [...names].slice(0, 60);
  };

  const miss = (stop: Stop, why: string): void => {
    misses.push({ name: stop.name, board: stop.board, why });
  };

  const visit = (stop: Stop): boolean => {
    let why: string | undefined;
    try {
      if (stop.from === 'home' && !goHome()) why = 'could not get back to Home';
      for (const step of stop.steps) why ??= take(step);
      if (why === undefined && !waitFor({ id: stop.expect }))
        why = `${stop.expect} is not on screen`;
      if (why === undefined) {
        pause(2000);
        photograph(stop);
        return true;
      }
    } catch (error) {
      why = String(error);
    }
    miss(stop, why);
    device.save(`shots/missed-${stop.name}.png`, device.screencap());
    say(`${stop.name}: not reached: ${why}`);
    // What was there instead, so that the log alone shows which selector was wrong.
    say(`  on screen: ${onScreenNames().join('; ')}`);
    return false;
  };

  /** One persona: `prepare` gives it fresh data and an open app, or says why it could not. */
  const walk = (one: Walk, prepare: () => string | undefined): void => {
    const skip = (why: string): void => {
      for (const stop of [...(one.welcome ? [one.welcome] : []), ...one.stops])
        if (!shots.some((s) => s.name === stop.name) && !misses.some((m) => m.name === stop.name))
          miss(stop, why);
      say(`${one.persona}: ${why}`);
    };
    const unprepared = prepare();
    if (unprepared !== undefined) {
      skip(unprepared);
      return;
    }
    if (one.welcome) visit(one.welcome);
    if (!device.flow('common/tour-sign-in.yaml', { PERSONA_USERNAME: one.persona })) {
      skip('the sign-in failed');
      return;
    }
    let previous = true;
    for (const stop of one.stops) {
      if (stop.from === 'here' && !previous) miss(stop, 'the screen before was not reached');
      else previous = visit(stop);
    }
  };

  return { shots, misses, walk };
}

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: 'out' },
      label: { type: 'string', default: 'emulator' },
      extras: { type: 'string', default: '' },
    },
  });
  const extras = values.extras.split(',').filter(Boolean);
  if (extras.some((name) => !/^[a-z_]+$/.test(name))) throw new Error('android-tour: bad --extras');
  const out = resolve(values.out);
  for (const name of ['shots', 'dumps', 'boards', 'debug'])
    mkdirSync(join(out, name), { recursive: true });
  const boardFolder = join(repoRoot, 'docs/design/screens');
  const boards = readdirSync(boardFolder)
    .filter((file) => file.endsWith('-android.png'))
    .map((file) => file.slice(0, -'-android.png'.length));
  for (const board of boards)
    copyFileSync(
      join(boardFolder, `${board}-android.png`),
      join(out, 'boards', `${board}-android.png`),
    );
  const accepted = parseAccepted(readFileSync(join(repoRoot, 'e2e/layout-accepted.yaml'), 'utf8'));
  const maestroBinary = async (): Promise<string> => {
    const given = process.env['MAESTRO_BIN'];
    if (given !== undefined && given !== '') return given;
    return installMaestro(join(homedir(), '.cache', 'cousj-tools', `maestro-${MAESTRO.version}`), {
      exists: existsSync,
      download: async (url) => {
        const response = await fetch(url);
        return { status: response.status, data: new Uint8Array(await response.arrayBuffer()) };
      },
      mkdir: (path) => {
        mkdirSync(path, { recursive: true });
      },
      writeFile: (path, data) => {
        writeFileSync(path, data);
      },
      unzip: (zip, dir) => spawnSync('unzip', ['-q', zip, '-d', dir], { stdio: 'inherit' }).status,
    });
  };
  const maestro = await maestroBinary();

  const adb = (args: string[]): Buffer => {
    const { stdout } = spawnSync('adb', args, { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 });
    return Buffer.isBuffer(stdout) ? stdout : Buffer.alloc(0);
  };
  const device: Device = {
    shell: (...args) => adb(['shell', ...args]).toString('utf8'),
    screencap: () => adb(['exec-out', 'screencap', '-p']),
    pause: (ms) => {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    },
    now: () => Date.now(),
    flow: (file, env = {}) => {
      // A flow or a restart can drop the device's forwards (device-link.ts): put back before each.
      for (const port of FORWARDED) adb(['reverse', `tcp:${port}`, `tcp:${port}`]);
      const given = Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
      const args = ['test', '--debug-output', join(out, 'debug', file), ...given];
      return (
        spawnSync(maestro, [...args, join(repoRoot, 'e2e/maestro', file)], {
          cwd: out,
          env: maestroEnv(process.env),
          stdio: 'inherit',
          timeout: 600_000,
        }).status === 0
      );
    },
    save: (path, data) => {
      writeFileSync(join(out, path), data);
    },
    say: (line) => {
      console.log(`tour: ${line}`);
    },
  };

  const { display, guessed } = parseDisplay(
    device.shell('wm', 'size'),
    device.shell('wm', 'density'),
    device.shell('dumpsys', 'window'),
  );
  const notes = [
    `${String(display.width)} x ${String(display.height)} px at ${String(display.density)} dpi${guessed ? '; the bars are guessed' : ''}`,
    `extras on: ${extras.join(', ') || 'none'}`,
  ];

  // A still status bar, so that two pictures of a still screen are the same.
  device.shell('settings', 'put', 'global', 'sysui_demo_allowed', '1');
  for (const command of [
    ['enter'],
    ['clock', '-e', 'hhmm', '0900'],
    ['battery', '-e', 'level', '100', '-e', 'plugged', 'false'],
    ['notifications', '-e', 'visible', 'false'],
  ])
    device.shell('am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', ...command);

  const tour = createTour(device, display, accepted);
  // Fresh data, the test map and the asked extras, as the flow runner does before each flow.
  const prepare = (): string | undefined => {
    const run = { cwd: repoRoot, stdio: 'inherit', timeout: 600_000 } as const;
    if (
      spawnSync(process.execPath, RESET_ARGS, run).status !== 0 ||
      spawnSync('docker', MAP_SETTING_ARGS, run).status !== 0
    )
      return 'the demo reset failed';
    try {
      if (extras.length > 0) psql(switchSql(extras));
    } catch {
      return 'an extra could not be switched on';
    }
    adb(CLEAR_BROWSER);
    return device.flow('common/start-dev-client.yaml') ? undefined : 'the app did not start';
  };
  for (const walk of PLAN) tour.walk(walk, prepare);

  const { shots, misses } = tour;
  const missing = unreached(boards, shots, misses);
  writeFileSync(join(out, 'tour.html'), renderPage(values.label, shots, missing, notes));
  writeFileSync(
    join(out, 'findings.json'),
    `${JSON.stringify({ label: values.label, notes, shots, misses, missing }, null, 2)}\n`,
  );
  console.log(
    `tour: ${String(shots.length)} screens, ${String(shots.reduce((n, s) => n + s.findings.length, 0))} findings, ` +
      `${String(shots.filter((s) => !s.stable).length)} unstable, ${String(missing.length)} of ${String(boards.length)} boards not reached`,
  );
  for (const m of missing) console.log(`tour: missing ${m.board}: ${m.why}`);
  if (shots.length === 0) process.exitCode = 1;
}

/* v8 ignore next -- @preserve */
if (import.meta.main) await main();
