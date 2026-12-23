// The pseudo-language check's judgement (B21 piece 3; 05 §13.2, §19.1): given the texts the screen tests
// rendered, which are written in the source instead of the catalogue, which show a key, and which sit on a
// line limit and may be cut once a language makes them longer.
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

/** The quoted and JSX texts of the sources (file → content), each with the files that hold it. */
export function sourceStrings(sources: Map<string, string>): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const literal = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|>\s*([A-Z][^<>{}\n=;]*?)\s*</g;
  for (const [file, content] of sources) {
    const code = content.replace(/\/\*[\s\S]*?\*\/|(?<![:'"])\/\/[^\n]*/g, '');
    for (const match of code.matchAll(literal)) {
      const text = match[1] ?? match[2] ?? match[3];
      if (!text) continue;
      found.set(text, [...(found.get(text) ?? []), file]);
    }
  }
  return found;
}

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
  const [, app = '', path = file] = /apps\/([^/]+)\/src\/(.*)$/.exec(file) ?? [];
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
      // The closest catalogue text: the one that says the most of it itself (its own value first).
      const match =
        known.find(({ key }) => catalogue[key] === text) ??
        known.find(({ pattern }) => pattern.test(text));
      if (match !== undefined) {
        const cut = `${screen}\n${match.key}`;
        if (rendered.clip === true && !mayBeCut.has(cut)) {
          const longer = pseudoLocalize(text).length;
          mayBeCut.set(cut, { key: match.key, screen, text, longer });
        }
      } else if (/^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_]+)+$/.test(text)) {
        // A dotted word is a key only when its first part is one the catalogue uses (not a host name).
        const root = `${text.split('.')[0] ?? ''}.`;
        const inCatalogue = Object.keys(catalogue).some((key) => key.startsWith(root));
        if (inCatalogue && !fixtures.includes(text)) {
          missingKeys.set(id, { screen, text });
        }
        // One lower-case word is a route stub or an id, not a label.
      } else if (/[A-Z ]/.test(text) && literals.has(text)) {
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
