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
import { NOT_WALKED, PLAN, type Step, type Stop } from './android-tour-plan.ts';
import { installMaestro, MAESTRO, maestroEnv } from './ios-sim-run.ts';
import {
  applyAccepted,
  checkLayout,
  parseAccepted,
  parseDump,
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
  return [f.kind, f.node, f.other === undefined ? '' : `with ${f.other}`, f.detail ?? '']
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

const pause = (ms: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

function adbRun(args: string[]): Buffer {
  const { stdout } = spawnSync('adb', args, { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 });
  return Buffer.isBuffer(stdout) ? stdout : Buffer.alloc(0);
}
const shell = (...args: string[]): string => adbRun(['shell', ...args]).toString('utf8');
const screencap = (): Buffer => adbRun(['exec-out', 'screencap', '-p']);

function dumpXml(): string {
  // Removed first: a dump that fails must not leave the last one to be read.
  shell('rm', '-f', '/sdcard/tour.xml');
  shell('uiautomator', 'dump', '/sdcard/tour.xml');
  return shell('cat', '/sdcard/tour.xml');
}

function waitFor(want: Selector, ms = 30_000): UiNode | undefined {
  const until = Date.now() + ms;
  do {
    const node = findNode(parseDump(dumpXml()), want);
    if (node !== undefined) return node;
    pause(1000);
  } while (Date.now() < until);
  return undefined;
}

function tapNode(node: UiNode): void {
  const { x1, y1, x2, y2 } = node.box;
  shell('input', 'tap', String(Math.round((x1 + x2) / 2)), String(Math.round((y1 + y2) / 2)));
  pause(1500);
}

const openLink = (url: string): void => {
  // Quoted for the device's shell: a `?` or `&` of the link is its own.
  shell('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', `'${url}'`, APP);
  pause(2000);
};

/** Home, by the tab bar, going back as far as needed; the app is opened again if back left it. */
function goHome(): boolean {
  for (let i = 0; i < 10; i++) {
    const roots = parseDump(dumpXml());
    const home = findNode(roots, { id: 'tabs\\.home' });
    if (findNode(roots, { id: 'home\\.bell' })) return true;
    if (home) tapNode(home);
    else if (roots.some((n) => n.pkg === APP)) {
      shell('input', 'keyevent', 'KEYCODE_BACK');
      pause(1000);
    } else {
      shell('monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1');
      pause(5000);
      if (findNode(parseDump(dumpXml()), { said: 'DEVELOPMENT SERVERS' })) openLink(DEV_SERVER);
      waitFor({ id: 'home\\.bell' });
    }
  }
  return false;
}

async function maestroBinary(): Promise<string> {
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
}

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
  const maestro = await maestroBinary();

  const flow = (file: string, env: Record<string, string> = {}): boolean => {
    // A flow or a restart can drop the device's forwards (device-link.ts): put back before each.
    for (const port of FORWARDED) adbRun(['reverse', `tcp:${port}`, `tcp:${port}`]);
    return (
      spawnSync(
        maestro,
        [
          'test',
          '--debug-output',
          join(out, 'debug', file),
          ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
          join(repoRoot, 'e2e/maestro', file),
        ],
        { cwd: out, env: maestroEnv(process.env), stdio: 'inherit', timeout: 600_000 },
      ).status === 0
    );
  };

  const { display, guessed } = parseDisplay(
    shell('wm', 'size'),
    shell('wm', 'density'),
    shell('dumpsys', 'window'),
  );
  const notes = [
    `${String(display.width)} x ${String(display.height)} px at ${String(display.density)} dpi${guessed ? '; the bars are guessed' : ''}`,
    `extras on: ${extras.join(', ') || 'none'}`,
  ];

  // A still status bar, so that two pictures of a still screen are the same.
  shell('settings', 'put', 'global', 'sysui_demo_allowed', '1');
  for (const command of [
    ['enter'],
    ['clock', '-e', 'hhmm', '0900'],
    ['battery', '-e', 'level', '100', '-e', 'plugged', 'false'],
    ['notifications', '-e', 'visible', 'false'],
  ])
    shell('am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', ...command);

  const shots: Shot[] = [];
  const misses: Miss[] = [];

  const photograph = (stop: Stop): void => {
    let picture = screencap();
    let xml = '';
    let stable = false;
    for (let attempt = 0; attempt < 3 && !stable; attempt++) {
      if (attempt > 0) pause(3000);
      picture = screencap();
      xml = dumpXml();
      stable = picture.equals(screencap());
    }
    writeFileSync(join(out, 'shots', `${stop.name}.png`), picture);
    writeFileSync(join(out, 'dumps', `${stop.name}.xml`), xml);
    const split = applyAccepted(checkLayout(xml, display), stop.name, accepted);
    shots.push({
      name: stop.name,
      board: stop.board,
      stable,
      findings: split.open,
      accepted: split.accepted.length,
    });
    console.log(
      `tour: ${stop.name}: ${String(split.open.length)} findings${stable ? '' : ', unstable'}`,
    );
    for (const finding of split.open) console.log(`tour:   ${findingLine(finding)}`);
  };

  /** Why the step could not be done, or undefined. */
  const take = (step: Step): string | undefined => {
    if ('link' in step) openLink(`${SCHEME}://${step.link}`);
    else if ('back' in step) {
      shell('input', 'keyevent', 'KEYCODE_BACK');
      pause(1500);
    } else if ('flow' in step) {
      if (!flow(join('common', step.flow))) return `the flow ${step.flow} failed`;
    } else if ('wait' in step) {
      if (!waitFor({ id: step.wait })) return `${step.wait} never showed`;
    } else if ('ifThere' in step) {
      const node = waitFor({ said: step.ifThere }, 4000);
      if (node) tapNode(node);
    } else {
      const want = 'tap' in step ? { id: step.tap } : { said: step.say };
      // An action bar's testID is its strip; the button in it is `<id>-primary`.
      const button =
        'tap' in step
          ? findNode(parseDump(dumpXml()), { id: `(?:${step.tap})-primary` })
          : undefined;
      let node = button ?? waitFor(want, 10_000);
      // Below the fold: swipe up a few times.
      for (let i = 0; i < 3 && !node; i++) {
        const x = String(Math.round(display.width / 2));
        shell(
          'input',
          'swipe',
          x,
          String(Math.round(display.height * 0.75)),
          x,
          String(Math.round(display.height * 0.4)),
          '300',
        );
        node = waitFor(want, 3000);
      }
      if (!node) return `${Object.values(want)[0] ?? ''} was not on screen`;
      tapNode(node);
    }
    return undefined;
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
    misses.push({ name: stop.name, board: stop.board, why });
    writeFileSync(join(out, 'shots', `missed-${stop.name}.png`), screencap());
    console.log(`tour: ${stop.name}: not reached: ${why}`);
    return false;
  };

  for (const walk of PLAN) {
    const planned = [...(walk.welcome ? [walk.welcome] : []), ...walk.stops];
    const skip = (why: string): void => {
      for (const stop of planned)
        if (!shots.some((s) => s.name === stop.name) && !misses.some((m) => m.name === stop.name))
          misses.push({ name: stop.name, board: stop.board, why });
      console.log(`tour: ${walk.persona}: ${why}`);
    };
    // Fresh data, the test map and the asked extras, as the flow runner does before each flow.
    if (
      spawnSync(process.execPath, RESET_ARGS, { cwd: repoRoot, stdio: 'inherit', timeout: 600_000 })
        .status !== 0 ||
      spawnSync('docker', MAP_SETTING_ARGS, { stdio: 'inherit', timeout: 60_000 }).status !== 0
    ) {
      skip('the demo reset failed');
      continue;
    }
    if (extras.length > 0) psql(switchSql(extras));
    adbRun(CLEAR_BROWSER);
    if (!flow('common/start-dev-client.yaml')) {
      skip('the app did not start');
      continue;
    }
    if (walk.welcome) visit(walk.welcome);
    if (!flow('common/tour-sign-in.yaml', { PERSONA_USERNAME: walk.persona })) {
      skip('the sign-in failed');
      continue;
    }
    let previous = true;
    for (const stop of walk.stops) {
      if (stop.from === 'here' && !previous)
        misses.push({
          name: stop.name,
          board: stop.board,
          why: 'the screen before was not reached',
        });
      else previous = visit(stop);
    }
  }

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

if (import.meta.main) await main();
