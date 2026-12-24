// edge-fetch-safe (design 08 §15.5, §15.3): an Edge Function never takes fetch itself; it goes through
// @cousj/net's safeFetch, which holds the allowed hosts, refuses redirects and private addresses and bounds time
// and size. The project's own API goes through _shared/project-fetch.ts. Read from the syntax tree, so every way
// to write the name is seen. A finding is any use of `fetch` as a value, under any of the global's names
// (globalThis, self, window), and `fetch` taken out of the global. Not seen: the global kept under another name
// (`const g = globalThis`), Reflect.get, WebSocket, EventSource, Deno.connect; review keeps those out.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const ROOT = join(import.meta.dirname, '..', '..');
const GLOBALS = new Set(['globalThis', 'self', 'window']);
/** The project's own API client: it refuses every other origin (project-fetch.test.ts). */
const ALLOWED = 'supabase/functions/_shared/project-fetch.ts';

/** The expression under parentheses, casts and `!`. */
function bare(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node)
    ? bare(node.expression)
    : node;
}

/** The member's name in `a.name` or `a['name']`. */
function member(node: ts.Node): { of: ts.Expression; name: string } | null {
  if (ts.isPropertyAccessExpression(node)) return { of: node.expression, name: node.name.text };
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    return { of: node.expression, name: node.argumentExpression.text };
  }
  return null;
}

function isGlobal(node: ts.Expression): boolean {
  const inner = bare(node);
  if (ts.isIdentifier(inner)) return GLOBALS.has(inner.text);
  const through = member(inner);
  return through !== null && GLOBALS.has(through.name) && isGlobal(through.of);
}

function keyText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) return name.text;
  return ts.isComputedPropertyName(name) && ts.isStringLiteralLike(name.expression)
    ? name.expression.text
    : null;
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

/** `{ fetch } = globalThis`, as a declaration, a default or an assignment. */
function takesFetch(node: ts.Node): boolean {
  if (
    (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) &&
    ts.isObjectBindingPattern(node.name) &&
    node.initializer !== undefined &&
    isGlobal(node.initializer)
  ) {
    return node.name.elements.some((e) => {
      const key = e.propertyName ?? (ts.isIdentifier(e.name) ? e.name : undefined);
      return key !== undefined && keyText(key) === 'fetch';
    });
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isObjectLiteralExpression(node.left) &&
    isGlobal(node.right)
  ) {
    return node.left.properties.some((p) => p.name !== undefined && keyText(p.name) === 'fetch');
  }
  return false;
}

/** The raw fetches of one source, as `file:line`. */
export function rawFetches(file: string, code: string): string[] {
  // Read as a module, as Deno reads it: without an import or export, `await (x)` would parse as a call of `await`.
  const source = ts.createSourceFile(file, `${code}\nexport {};`, ts.ScriptTarget.Latest, true);
  const lines = new Set<number>();
  const visit = (node: ts.Node): void => {
    // A type takes no value: `typeof fetch` in a seam's type is fine.
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    const access = member(node);
    const found =
      (ts.isIdentifier(node) && node.text === 'fetch' && !isNameOnly(node)) ||
      (access !== null && access.name === 'fetch' && isGlobal(access.of)) ||
      takesFetch(node);
    if (found) lines.add(source.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...lines].map((line) => `${file}:${String(line)}`);
}

export function scanEdgeFunctions(): { files: string[]; findings: string[] } {
  const files = readdirSync(join(ROOT, 'supabase', 'functions'), {
    recursive: true,
    withFileTypes: true,
  })
    .filter((e) => e.isFile() && /\.[cm]?[jt]sx?$/.test(e.name) && !/\.test\.[jt]sx?$/.test(e.name))
    .map((e) => relative(ROOT, join(e.parentPath, e.name)).replaceAll('\\', '/'))
    .filter((path) => path !== ALLOWED && !path.includes('node_modules/'));
  return {
    files,
    findings: files.flatMap((path) => rawFetches(path, readFileSync(join(ROOT, path), 'utf8'))),
  };
}
