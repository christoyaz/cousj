// The scene-coverage check (design 09 §4.12; demo script OQ-DS-2): every core scene of
// docs/presentation/demo-script.md (DS-01 to DS-12) has a Maestro flow tagged `scene:DS-nn` for its app part, and
// the two console scenes also have their Playwright spec. The extras' scenes (DS-X…) are behind flags that are off.
// Scenes without a test today are listed below: the list only gets shorter, since a listed scene that has its test
// fails, and so does any other scene without one. `pnpm test` runs it (scene-coverage.test.ts).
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
  specs: string[];
  knownMissing: Record<string, string>;
}

const scenes = (script: string): string[] =>
  [...script.matchAll(/^### (DS-\d{2}) /gm)].map((m) => m[1] ?? '');

/** The scene tags of a flow's header (above `---`), comments apart. */
const tags = (flow: string): string[] =>
  [...(flow.split(/^---$/m)[0] ?? '').matchAll(/^\s*-\s*scene:(\S+)\s*$/gm)].map((m) => m[1] ?? '');

export function coverage(inputs: Inputs): { id: string; covered: boolean }[] {
  const tagged = new Set(Object.values(inputs.flows).flatMap(tags));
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
