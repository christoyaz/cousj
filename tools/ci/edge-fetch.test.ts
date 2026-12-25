// edge-fetch-safe (design 08 §15.5, §15.3): an Edge Function takes no fetch of its own. Every way to name the
// global is a finding, called or handed on; a property of that name, and a type, are not.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED,
  isScanned,
  rawFetches,
  scanEdgeFunctions,
  STAGED_PACKAGES,
} from './edge-fetch.ts';

const RAW: [string, string][] = [
  ['a call', `await fetch(url);`],
  ['a call with options', `await fetch(url, { method: 'POST' });`],
  ['globalThis.fetch', `await globalThis.fetch(url);`],
  ["globalThis['fetch']", `await globalThis['fetch'](url);`],
  ['a template key', 'await globalThis[`fetch`](url);'],
  ['self.fetch', `await self.fetch(url);`],
  ["self['fetch']", `self['fetch'](url);`],
  ['window.fetch', `await window.fetch(url);`],
  ['optional access', `await globalThis?.fetch(url);`],
  ['a cast global', `await (globalThis as any).fetch(url);`],
  ['a non-null global', `await globalThis!.fetch(url);`],
  ['a parenthesised global', `await (globalThis).fetch(url);`],
  ['the global through itself', `await globalThis.self.fetch(url);`],
  ['a parenthesised fetch', `await (fetch)(url);`],
  ['an alias', `const send = fetch;`],
  ['a let', `let later = fetch;`],
  ['a global alias', `const later = globalThis.fetch;`],
  ['taken out of the global', `const { fetch: taken } = globalThis;`],
  ['taken out, same name', `const { fetch } = globalThis;`],
  ['taken out, quoted', `const { 'fetch': taken } = self;`],
  ['taken out, computed', `const { ['fetch']: taken } = window;`],
  [
    'taken out by a parameter default',
    `function f({ fetch: send }: Seam = globalThis) { return send; }`,
  ],
  ['taken out by assignment', `({ fetch: send } = globalThis);`],
  ['a nullish fallback', `const f = options.fetch ?? fetch;`],
  ['an or fallback', `const f = options.fetch || globalThis.fetch;`],
  ['a shorthand property', `const held = { fetch };`],
  ['a property value', `const held = { fetch: globalThis.fetch, ...o };`],
  ['a ternary', `const picked = c ? o.fetch : globalThis.fetch;`],
  ['bound', `const bound = globalThis.fetch.bind(globalThis);`],
  ['an argument', `deps.use(window.fetch, url);`],
  ['an array', `return [globalThis['fetch']];`],
  ['a default', `function f(send = fetch) { return send(url); }`],
  ['an arrow default', `const f = (send = globalThis.fetch) => send(url);`],
  ['a destructured default', `function f({ fetch = globalThis.fetch }) { return 1; }`],
  ['a renamed destructured default', `function f({ fetch: send = fetch }) { return send(url); }`],
  ['another name, typed', `function f({ doIt: send = fetch }: Seam) { return send(url); }`],
  ['a comment before the key', `function f({ /* seam */ doIt: send = fetch }: Seam) {}`],
  ['a quoted key', `function f({ 'do-it': send = fetch }: Seam) {}`],
  ['a $ name', `const { $send: $f = fetch } = o;`],
  ['an array default', `const [send = fetch] = list;`],
  ['a returned value', `return fetch;`],
  ['exported', `export { fetch };`],
  ['a fallback to the global', `await (options.api ?? globalThis).fetch(url);`],
  ['a chosen global', `await (c ? o : globalThis).fetch(url);`],
  ['a comma before the global', `await (0, globalThis).fetch(url);`],
  ['taken out of a fallback', `const { fetch: send } = options ?? globalThis;`],
  ['taken out of a nested global', `const { self: { fetch: send } } = globalThis;`],
  ['taken out through an array', `const [{ fetch: send }] = [globalThis];`],
  ['a spread global', `await ({ ...globalThis }).fetch(url);`],
  ['an awaited global', `await (await globalThis).fetch(url);`],
  ['a computed key', `await globalThis['fe' + 'tch'](url);`],
  ['a key in a variable', `const { [k]: send } = globalThis;`],
  ['the rest of the global', `const { ...all } = globalThis;`],
  ['the global kept', `const g = globalThis;`],
  ['reflection', `Reflect.get(globalThis, 'fetch');`],
  ['a descriptor', `Object.getOwnPropertyDescriptor(self, 'fetch');`],
  ['fetch with type arguments', `const h = fetch<string>;`],
];

const CLEAN: [string, string][] = [
  ['a type', `interface Seam { fetch?: typeof fetch; }`],
  ['a global type', `interface Seam { fetch?: typeof globalThis.fetch; }`],
  ['a type in a parameter', `function f(send: typeof fetch) { return send; }`],
  ['a seam passed on', `await safeFetch(url, { fetch: options.fetch });`],
  ["another object's fetch", `await deps.fetch(url);`],
  ["another object's ['fetch']", `await deps['fetch'](url);`],
  [
    'a method named fetch',
    `export default { fetch(request: Request) { return new Response(request.url); } };`,
  ],
  ['a key taken from another object', `const { fetch: send } = options;`],
  ['a comment and a string', `// fetch(url)\nconst s = 'fetch(url) globalThis.fetch';`],
  ['another name', `await safeFetch(url); await prefetch(url); refetch();`],
  [
    "the global's other members",
    `const id = globalThis.crypto.randomUUID(); self['setTimeout'](run, 1);`,
  ],
  ['asking whether a global exists', `if (typeof window === 'undefined') run();`],
  ['a key named window', `const limit = { window: 60 }; use(limit.window);`],
];

describe('edge-fetch-safe', () => {
  it.each(RAW)('finds %s', (_, code) => {
    expect(rawFetches('f.ts', code)).not.toEqual([]);
  });

  it.each(CLEAN)('leaves %s alone', (_, code) => {
    expect(rawFetches('f.ts', code)).toEqual([]);
  });

  it('gives the line of each finding', () => {
    expect(rawFetches('f.ts', 'const a = 1;\nawait fetch(a);')).toEqual(['f.ts:2']);
  });

  it('leaves out only tests and vitest.config.ts, which the deploy leaves out too', () => {
    expect(isScanned('supabase/functions/x/push.config.ts')).toBe(true);
    expect(isScanned('packages/push/vitest.config.ts')).toBe(false);
    expect(isScanned('supabase/functions/x/handler.test.ts')).toBe(false);
  });

  it.each(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts'])('scans a .%s file', (ext) => {
    expect(isScanned(`supabase/functions/x/a.${ext}`)).toBe(true);
  });

  it('leaves out the three files that may hold a raw fetch, and no other', () => {
    expect([...ALLOWED]).toEqual([
      'supabase/functions/_shared/project-fetch.ts',
      'packages/net/src/safe-fetch.ts',
      'packages/push/src/expo.ts',
    ]);
  });

  it('scans the packages the deploy stages beside the functions', () => {
    const deploy = readFileSync(join(import.meta.dirname, '../../infra/scripts/deploy.sh'), 'utf8');
    const staged = /^FUNCTION_PACKAGES=\((.*)\)$/m.exec(deploy)?.[1]?.split(' ');
    expect(staged).toEqual([...STAGED_PACKAGES]);
    const { files } = scanEdgeFunctions();
    for (const name of STAGED_PACKAGES) {
      expect(files.some((file) => file.startsWith(`packages/${name}/`))).toBe(true);
    }
  });

  it('finds no raw fetch in the Edge Functions of this repository', () => {
    const found = scanEdgeFunctions();
    expect(found.files.length).toBeGreaterThan(10);
    expect(
      found.findings,
      'call safeFetch (@cousj/net) or projectFetch, or rename a local called fetch, self or window (design 08 §15.5)',
    ).toEqual([]);
  });
});
