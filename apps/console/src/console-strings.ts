// The sentences of @cousj/i18n the console's build carries, worked out from the code at build time, so the
// phone's strings stay out of its bundle and no list is kept by hand. vite.config.ts and vitest.config.ts apply
// the plugin below, so the component tests run on the strings that ship.
//
// Kept: every `console.` key; the families whose member only the server names (`errors.<code>`, the settings'
// `settings.<key>.help`); and every other key that the console's sources, or the packages it takes code from,
// write: as a literal (a plural by its base name), or as the start of a template or concatenated key.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Catalogue = Record<string, string>;

const PLURAL = /_(?:zero|one|two|few|many|other)$/u;
const LITERAL = /['"`]([A-Za-z][\w.]*\.[\w.]+)['"`]/gu;
// `chat.quickReply.${code}` or 'chat.quickReply.' + code.
const STARTS = [/`((?:[A-Za-z]\w*\.)+[\w.]*)\$\{/gu, /['"]((?:[A-Za-z]\w*\.)+)['"]\s*\+/gu];

/** The code whose keys count: the console's and the shared packages', tests left out. */
export function consoleSources(root: string = join(import.meta.dirname, '../../..')): string[] {
  const folders = ['apps/console/src', 'packages/api-client/src', 'packages/schemas/src'];
  return folders.flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/u.test(file) && !/\.test\.tsx?$/u.test(file))
      .map((file) => readFileSync(join(root, folder, file), 'utf8')),
  );
}

export function consoleStrings(catalogue: Catalogue, sources: readonly string[]): Catalogue {
  const groups = new Set(Object.keys(catalogue).map((key) => key.split('.')[0]));
  const written = new Set<string>();
  const families = new Set(['console.', 'errors.']);
  for (const text of sources) {
    for (const match of text.matchAll(LITERAL)) written.add(match[1] as string);
    for (const pattern of STARTS) {
      for (const match of text.matchAll(pattern)) {
        const start = match[1] as string;
        if (groups.has(start.split('.')[0])) families.add(start);
      }
    }
  }
  const kept = (key: string) =>
    written.has(key.replace(PLURAL, '')) ||
    written.has(key) ||
    (key.startsWith('settings.') && key.endsWith('.help')) ||
    [...families].some((family) => key.startsWith(family));
  return Object.fromEntries(Object.entries(catalogue).filter(([key]) => kept(key)));
}

/** The Vite plugin: en.json as the console carries it, before Vite reads it as a module. */
export function ownStrings() {
  return {
    name: 'console-strings',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (!/[\\/]i18n[\\/]en\.json$/u.test(id)) return null;
      const catalogue = JSON.parse(code) as Catalogue;
      return { code: JSON.stringify(consoleStrings(catalogue, consoleSources())), map: null };
    },
  };
}
