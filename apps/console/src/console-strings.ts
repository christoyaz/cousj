// The sentences of @cousj/i18n the console's build carries, worked out from the code at build time, so the
// phone's strings stay out of its bundle and no list is kept by hand. vite.config.ts and vitest.config.ts apply
// the plugin below, so the component tests run on the strings that ship.
//
// Kept: every `console.` key; the families whose member only the server names (`errors.<code>`, the settings'
// `settings.<key>.help`); and every other key that the console's sources, or the packages it takes code from,
// write: as a literal (a plural by its base name), or as the start of a template or concatenated key.
// `console:dev` works the set out when it first reads en.json: restart it after writing a key from another group.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Catalogue = Record<string, string>;

const PLURAL = /_(?:zero|one|two|few|many|other)$/u;
const LITERAL = /['"`]([A-Za-z][\w.]*\.[\w.]+)['"`]/gu;
// `chat.quickReply.${code}`, or 'chat.quickReply.' written on its own to be joined to later.
const STARTS = [/`((?:[A-Za-z]\w*\.)+[\w.]*)\$\{/gu, /['"]((?:[A-Za-z]\w*\.)+)['"]/gu];
// A sentence that takes another one in: $t(key) or $t(key, options).
const NESTED = /\$t\(\s*([\w.]+)/gu;

/** The files whose keys count: the console's and the shared packages', tests and this file left out. */
export function consoleSourceFiles(root: string = join(import.meta.dirname, '../../..')): string[] {
  const folders = ['apps/console/src', 'packages/api-client/src', 'packages/schemas/src'];
  return folders.flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
      // This file names key starts to match them, not to show them.
      .filter((file) => /\.tsx?$/u.test(file) && !/\.test\.tsx?$|^console-strings\.ts$/u.test(file))
      .map((file) => join(root, folder, file)),
  );
}

export const consoleSources = (): string[] =>
  consoleSourceFiles().map((file) => readFileSync(file, 'utf8'));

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
  const names = new Set(Object.keys(catalogue).filter(kept));
  // A Set keeps being walked as it grows, so a sentence nested in a nested one comes too.
  for (const name of names) {
    for (const match of (catalogue[name] as string).matchAll(NESTED)) {
      const inner = match[1] as string;
      for (const key of Object.keys(catalogue)) {
        if (key === inner || key.replace(PLURAL, '') === inner) names.add(key);
      }
    }
  }
  return Object.fromEntries(Object.entries(catalogue).filter(([key]) => names.has(key)));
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
