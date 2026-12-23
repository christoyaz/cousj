// Only `pnpm pseudo:check` loads this (jest --setupFilesAfterEnv): it records the texts and accessible names
// of every element a test renders, so a state the screen left is still read, and whether a line limit holds
// them (tools/pseudo/analyze.ts). The test renderer has no commit hook, so it reads React's element calls.
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Props = Record<string, unknown> | null | undefined;
type Runtime = Record<string, unknown>;

const NAMES = ['accessibilityLabel', 'accessibilityHint', 'aria-label', 'placeholder', 'title'];
const seen = new Map<string, { text: string; clip?: boolean }>();

function add(text: unknown, clip = false): void {
  if (typeof text !== 'string' || text === '') return;
  seen.set(`${String(clip)}${text}`, clip ? { text, clip } : { text });
}

/** The line the children write (`{name} · {time}` is one line), and the elements under a line limit. */
function line(children: unknown, clip: boolean): void {
  const parts = [children].flat();
  add(parts.filter((part) => typeof part === 'string' || typeof part === 'number').join(''), clip);
  if (!clip) return;
  for (const part of parts) {
    const props = (part as { props?: Props } | null)?.props;
    if (props) line(props['children'], clip);
  }
}

export function record(props: Props): void {
  if (!props) return;
  for (const name of NAMES) add(props[name]);
  line(props['children'], typeof props['numberOfLines'] === 'number');
}

export const collected = (): { text: string; clip?: boolean }[] => [...seen.values()];

/** Wraps React's element calls for every module loaded from now on. */
export function installHarvest(): void {
  for (const name of ['react/jsx-runtime', 'react/jsx-dev-runtime']) {
    jest.doMock(name, () => {
      const actual = jest.requireActual<Runtime>(name);
      const wrapped: Runtime = { ...actual };
      for (const call of ['jsx', 'jsxs', 'jsxDEV']) {
        const make = actual[call];
        if (typeof make !== 'function') continue;
        wrapped[call] = (type: unknown, props: Props, ...rest: unknown[]): unknown => {
          record(props);
          return (make as (...args: unknown[]) => unknown)(type, props, ...rest);
        };
      }
      return wrapped;
    });
  }
}

const out = process.env['PSEUDO_HARVEST'] as string | undefined;
if (out !== undefined) {
  installHarvest();
  afterAll(() => {
    if (seen.size === 0) return;
    const file = expect.getState().testPath ?? 'unknown';
    writeFileSync(join(out, `${randomUUID()}.json`), JSON.stringify({ file, texts: collected() }));
  });
}
