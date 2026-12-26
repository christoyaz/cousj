// The console's build ships only the sentences it can ask for (09 §6 bundle budget): the phone's strings stay out,
// and every key written in the console's sources stays in.
import en from '@cousj/i18n/en.json';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { consoleStrings, inConsole } from './console-strings';

const catalogue: Record<string, string> = en;
const sources = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/u.test(file) && !/\.test\.tsx?$|^console-strings\.ts$/u.test(file))
  .map((file) => readFileSync(join(import.meta.dirname, file), 'utf8'));

describe('the console’s strings', () => {
  it('keeps every key the sources name', () => {
    const named = sources
      .flatMap((text) => [...text.matchAll(/['"`]([A-Za-z][\w.]*\.[\w.]+)['"`]/gu)])
      .map(([, key]) => key as string)
      .filter((key) => Object.hasOwn(catalogue, key));
    expect(named.length).toBeGreaterThan(400);
    expect(named.filter((key) => !inConsole(key))).toEqual([]);
  });

  it('keeps every group a key is built from at run time', () => {
    const built = sources
      .flatMap((text) => [...text.matchAll(/\bt\(\s*`([^`$]*)\$\{|exists\(\s*`([^`$]*)\$\{/gu)])
      .map(([, asked, seen]) => (asked ?? seen) as string);
    expect(built.length).toBeGreaterThan(20);
    expect(built.filter((start) => !inConsole(`${start}x`))).toEqual([]);
  });

  it('leaves the phone’s sentences out and keeps the kept ones word for word', () => {
    const kept: Record<string, string> = consoleStrings(catalogue);
    expect(kept['errors.unknown']).toBe(catalogue['errors.unknown']);
    expect(kept['common.signOut']).toBe(catalogue['common.signOut']);
    const groups = new Set(Object.keys(kept).map((key) => key.split('.')[0]));
    expect([...groups].sort()).toEqual(['chat', 'common', 'console', 'errors', 'settings']);
    expect(Object.keys(kept).length).toBeLessThan(Object.keys(catalogue).length * 0.6);
  });
});
