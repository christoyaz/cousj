// edge-fetch-safe (design 08 §15.5, §15.3): an Edge Function never takes fetch itself; it goes through
// @cousj/net's safeFetch, which holds the allowed hosts, refuses redirects and private addresses and bounds time
// and size. The project's own API goes through _shared/project-fetch.ts. Read from the syntax tree, over the
// functions and the packages the deploy stages beside them. A finding is any use of `fetch` as a value (so no local
// may carry that name), and any use of the global (globalThis, self, window) other than naming one of its other
// members (so no local may be called `self` or `window` either). Not seen: node:http and other modules that reach the network, `new Function`, WebSocket, EventSource,
// Deno.connect, and a file named *.test.ts that shipped code imports; review keeps those out.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const ROOT = join(import.meta.dirname, '..', '..');
const GLOBALS = new Set(['globalThis', 'self', 'window']);
/** deploy.sh's FUNCTION_PACKAGES (the test holds the two equal). */
export const STAGED_PACKAGES = ['push', 'net', 'i18n'] as const;
export const ALLOWED = new Set([
  // The project's own API client: it refuses every other origin (project-fetch.test.ts).
  'supabase/functions/_shared/project-fetch.ts',
  // safeFetch itself.
  'packages/net/src/safe-fetch.ts',
  // Known since Wed 9 Dec 2026 (BUILD-STEPS B15): the push sender keeps its own fetch until it moves to safeFetch.
  'packages/push/src/expo.ts',
]);

/** A wrapper that changes nothing about the value: parentheses, a cast, `!`. */
function isWrapper(node: ts.Node): boolean {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node)
  );
}

/** The member's name in `a.name` or `a['name']`. */
function member(node: ts.Node): { of: ts.Expression; name: string } | null {
  if (ts.isPropertyAccessExpression(node)) return { of: node.expression, name: node.name.text };
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return { of: node.expression, name: node.argumentExpression.text };
  }
  return null;
}

/** True when this use of the global only names one of its other members. */
function namesAnotherMember(node: ts.Node): boolean {
  let used = node;
  while (isWrapper(used.parent)) used = used.parent;
  const parent = used.parent;
  if (ts.isTypeOfExpression(parent)) return true;
  const access = member(parent);
  if (access === null || access.of !== used || access.name === 'fetch') return false;
  return GLOBALS.has(access.name) ? namesAnotherMember(parent) : true;
}

/** True where the identifier `fetch` names something else than the value: a property, a key or a declaration. */
function isNameOnly(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.name === node;
  if (ts.isBindingElement(parent)) return parent.initializer !== node;
  if (ts.isShorthandPropertyAssignment(parent)) return false;
  if (ts.isExportSpecifier(parent)) return false;
  return 'name' in parent && parent.name === node;
}

/** The raw fetches of one source, as `file:line`. */
export function rawFetches(file: string, code: string): string[] {
  // Read as a module, as Deno reads it: without an import or export, `await (x)` would parse as a call of `await`.
  const source = ts.createSourceFile(file, `${code}\nexport {};`, ts.ScriptTarget.Latest, true);
  const lines = new Set<number>();
  const visit = (node: ts.Node): void => {
    // A type takes no value: `typeof fetch` in a seam's type is fine.
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    const found =
      ts.isIdentifier(node) &&
      !isNameOnly(node) &&
      (node.text === 'fetch' || (GLOBALS.has(node.text) && !namesAnotherMember(node)));
    if (found) lines.add(source.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...lines].map((line) => `${file}:${String(line)}`);
}

/** True for a shipped source file: the deploy leaves the tests and vitest.config.ts out of the packages. */
export function isScanned(path: string): boolean {
  return (
    /\.[cm]?[jt]sx?$/.test(path) &&
    !/(\.test\.[jt]sx?|\/vitest\.config\.ts)$/.test(path) &&
    !path.includes('node_modules/') &&
    !ALLOWED.has(path)
  );
}

export function scanEdgeFunctions(): { files: string[]; findings: string[] } {
  const folders = ['supabase/functions', ...STAGED_PACKAGES.map((name) => `packages/${name}`)];
  const files = folders
    .flatMap((folder) =>
      readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => relative(ROOT, join(e.parentPath, e.name)).replaceAll('\\', '/')),
    )
    .filter(isScanned);
  return {
    files,
    findings: files.flatMap((path) => rawFetches(path, readFileSync(join(ROOT, path), 'utf8'))),
  };
}
