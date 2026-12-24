// The scene-coverage check (design 09 §4.12; demo script OQ-DS-2): every core scene of
// docs/presentation/demo-script.md (DS-01 to DS-12) has a Maestro flow tagged `scene:DS-nn` for its app part, and
// the two console scenes also have their Playwright spec. The extras' scenes (DS-X…) are behind flags that are off.
// A flow counts when a suite runs it (the folders e2e/maestro/config.yaml lists) and it has a command. Scenes without
// a test today are listed below: a listed scene that gets its test fails until it is taken off, and any other scene
// without one fails; a new entry in the list is seen in review. `pnpm test` runs it (scene-coverage.test.ts).
// Usage: node tools/checks/scene-coverage.ts   (prints the missing list)
import { read, walk } from './lib/repo.ts';

/** 09 §4.12, OQ-DS-2: the console part of a scene is a Playwright spec. */
const CONSOLE_SPECS: Record<string, string> = {
  'DS-08': 'apps/console/e2e/moderation.spec.ts',
  'DS-10': 'apps/console/e2e/contests.spec.ts',
};

export const KNOWN_MISSING: Record<string, string> = {
  'DS-04 app': 'requests-01 (accept) is not written',
  'DS-08 app': 'safe-01 (report) is not written',
  'DS-09 app': 'trips-01 to -03 are not written',
  'DS-10 app': 'day-01, day-05 and arr-02 are not written',
  'DS-12 app': 'no flow is tagged for the iPhone scene',
};

export interface Inputs {
  script: string;
  /** Maestro flows by path. */
  flows: Record<string, string>;
  /** The globs of e2e/maestro/config.yaml `flows:`, from that folder. */
  suites: string[];
  specs: string[];
  knownMissing: Record<string, string>;
}

const scenes = (script: string): string[] =>
  [...script.matchAll(/^### (DS-\d{2}) /gm)].map((m) => m[1] ?? '');

/** The scene tags of a flow's `tags:` list, comments apart; none when the flow has no command to run. */
function tags(flow: string): string[] {
  const [header = '', ...body] = flow.split(/^---$/m);
  if (!/^\s*- /m.test(body.join('\n'))) return [];
  const list = /^tags:[^\n]*\n((?:[ \t]*(?:-[^\n]*|#[^\n]*)\n)*)/m.exec(`${header}\n`)?.[1] ?? '';
  return [...list.matchAll(/^\s*-\s*scene:(\S+)\s*$/gm)].map((m) => m[1] ?? '');
}

/** Whether a suite runs the flow: `*` is the top folder's files, `name/*` one folder's. */
function run(path: string, suites: string[]): boolean {
  const file = path.replace(/^e2e\/maestro\//, '');
  const folder = file.includes('/') ? `${file.slice(0, file.lastIndexOf('/'))}/*` : '*';
  return suites.includes(folder);
}

const ran = (inputs: Inputs): [string, string][] =>
  Object.entries(inputs.flows).filter(([path]) => run(path, inputs.suites));

export function coverage(inputs: Inputs): { id: string; covered: boolean }[] {
  const tagged = new Set(ran(inputs).flatMap(([, flow]) => tags(flow)));
  return scenes(inputs.script).flatMap((scene) => {
    const app = { id: `${scene} app`, covered: tagged.has(scene) };
    const spec = CONSOLE_SPECS[scene];
    return spec === undefined
      ? [app]
      : [app, { id: `${scene} console`, covered: inputs.specs.includes(spec) }];
  });
}

export function problems(inputs: Inputs): string[] {
  const list = coverage(inputs);
  const out = list
    .filter((s) => !s.covered && !(s.id in inputs.knownMissing))
    .map((s) => `${s.id} has no test`);
  for (const [heading] of inputs.script.matchAll(/^#+[ \t]+DS-\d.*$/gm))
    if (!/^### DS-\d{2} /.test(heading))
      out.push(`the script's heading "${heading}" is not "### DS-nn · title"`);
  for (const id of Object.keys(inputs.knownMissing)) {
    const scene = list.find((s) => s.id === id);
    if (scene === undefined)
      out.push(`${id} is listed as missing but the script has no such scene`);
    else if (scene.covered) out.push(`${id} has a test now: take it off the missing list`);
  }
  const held = new Set(scenes(inputs.script));
  for (const [path, flow] of Object.entries(inputs.flows))
    for (const tag of tags(flow))
      if (!held.has(tag) && !tag.startsWith('DS-X'))
        out.push(`${path} is tagged scene:${tag}, which the script does not hold`);
  return out;
}

export function repoInputs(): Inputs {
  return {
    script: read('docs/presentation/demo-script.md'),
    flows: Object.fromEntries(
      walk('e2e/maestro')
        .filter((path) => path.endsWith('.yaml'))
        .map((path) => [path, read(path)]),
    ),
    suites: [
      ...(read('e2e/maestro/config.yaml').split(/^flows:$/m)[1] ?? '').matchAll(
        /^\s*-\s*'([^']+)'/gm,
      ),
    ].map((m) => m[1] ?? ''),
    specs: walk('apps/console/e2e'),
    knownMissing: KNOWN_MISSING,
  };
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const inputs = repoInputs();
  const found = problems(inputs);
  for (const [id, why] of Object.entries(inputs.knownMissing))
    console.log(`missing: ${id} (${why})`);
  for (const problem of found) console.error(`scene-coverage: ${problem}`);
  if (found.length > 0) process.exitCode = 1;
  else console.log('scene-coverage: OK');
}
