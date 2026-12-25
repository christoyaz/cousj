// The pseudo-language check's judgement (B21 piece 3; 05 §13.2, §19.1): given the texts the screen tests
// rendered, which are written in the source instead of the catalogue, which show a key, and which sit on a
// line limit and may be cut once a language makes them longer.
import ts from 'typescript';
import { type Catalogue, pseudoLocalize } from '../../packages/i18n/index.ts';

/** One rendered text or accessible name; `clip` when a line limit may cut it. */
export interface Rendered {
  text: string;
  clip?: boolean;
}

/** What one test file rendered. */
export interface Harvest {
  file: string;
  texts: Rendered[];
}

export interface Finding {
  screen: string;
  text: string;
}

export interface Findings {
  hardCoded: Finding[];
  missingKeys: Finding[];
  mayBeCut: (Finding & { key: string; longer: number })[];
}

/** The developer gallery (05 §2): its screens and sample texts never ship. */
export const DEV_ONLY = /[\\/]features[\\/]gallery[\\/]/;

/** 02 §6.2.2's districts: stored with a gate and shown as stored, so not the catalogue's. */
export const STORED_DATA = [
  'Beirut',
  'Metn',
  'Kesrouan',
  'Baabda',
  'Koura',
  'Tripoli',
  'Saida',
  'Zahle',
  'Other',
];

/** The string, template and JSX texts of the sources (file → content), each with the files that hold it. */
export function sourceStrings(sources: Map<string, string>): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const [file, content] of sources) {
    const add = (text: string): void => {
      if (text !== '') found.set(text, [...(found.get(text) ?? []), file]);
    };
    const visit = (node: ts.Node): void => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) add(node.text);
      else if (ts.isJsxText(node)) add(node.text.replace(/\s+/g, ' ').trim());
      ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile(file, content, ts.ScriptTarget.Latest, false));
  }
  return found;
}

const KEY_SHAPED = /(?<![\w@./-])[a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+(?![\w@/-])/g;

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One pattern per catalogue text. A text of placeholders only is left out: it would match anything. */
function matchers(catalogue: Catalogue): { key: string; pattern: RegExp }[] {
  return Object.entries(catalogue).flatMap(([key, value]) => {
    const parts = value.split(/\{\{[^}]*\}\}|\$t\([^)]*\)/);
    if (!/[A-Za-z]{2}/.test(parts.join(''))) return [];
    return [{ key, pattern: new RegExp(`^${parts.map(escape).join('[\\s\\S]+?')}$`) }];
  });
}

/** `apps/mobile/src/features/trip/__tests__/Trip.test.tsx` → `mobile: features/trip/Trip`. */
export function screenName(file: string): string {
  const unix = file.replaceAll('\\', '/');
  const [, app = '', path = unix] = /apps\/([^/]+)\/src\/(.*)$/.exec(unix) ?? [];
  const name = path.replace('__tests__/', '').replace(/\.test\.tsx?$/, '');
  return app === '' ? name : `${app}: ${name}`;
}

export function analyze(
  harvests: Harvest[],
  catalogue: Catalogue,
  literals: Map<string, string[]>,
  /** The tests' own content: a dotted word they hold is data (a settings key), not a lost i18n key. */
  fixtures: string,
): Findings {
  const known = matchers(catalogue);
  const hardCoded = new Map<string, Finding>();
  const missingKeys = new Map<string, Finding>();
  const mayBeCut = new Map<string, Finding & { key: string; longer: number }>();
  for (const { file, texts } of harvests) {
    const screen = screenName(file);
    for (const rendered of texts) {
      const text = rendered.text.trim();
      if (!/[A-Za-z]{2}/.test(text)) continue;
      const id = `${screen}\n${text}`;
      // An exact catalogue value is the catalogue's. A text written whole in the source is not, even when a
      // broad template (`{{campus}} to {{place}}`) fits it. Then the templates explain the rest.
      const exact = known.find(({ key }) => catalogue[key] === text);
      // A dotted word, alone or inside a line, is a key shown raw when the catalogue has it, or when its
      // first part is one the catalogue uses (not a host name) and the tests do not hold it as data.
      for (const [word] of exact === undefined ? text.matchAll(KEY_SHAPED) : []) {
        const root = `${word.split('.')[0] ?? ''}.`;
        const data = new RegExp(`(?<![\\w.])${escape(word)}(?![\\w.])`).test(fixtures);
        const lost = !data && Object.keys(catalogue).some((key) => key.startsWith(root));
        if (catalogue[word] !== undefined || lost) {
          missingKeys.set(`${screen}\n${word}`, { screen, text: word });
        }
      }
      // One lower-case word is a route stub or an id, not a label.
      const written = /[A-Z ]/.test(text) && literals.has(text);
      const match =
        exact ?? (written ? undefined : known.find(({ pattern }) => pattern.test(text)));
      if (match !== undefined) {
        const cut = `${screen}\n${match.key}`;
        if (rendered.clip === true && !mayBeCut.has(cut)) {
          const longer = pseudoLocalize(text).length;
          mayBeCut.set(cut, { key: match.key, screen, text, longer });
        }
      } else if (written && !STORED_DATA.includes(text)) {
        hardCoded.set(id, { screen, text });
      }
    }
  }
  return {
    hardCoded: [...hardCoded.values()],
    missingKeys: [...missingKeys.values()],
    mayBeCut: [...mayBeCut.values()],
  };
}
