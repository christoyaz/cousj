// The console's build ships only the sentences it can show (design 05 §16's size budget). The set is worked out
// from the code, so these tests say how a key is found, and that every key a call asks for is there.
import en from '@cousj/i18n/en.json';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { consoleSources, consoleStrings } from './console-strings';

const made = {
  'console.a.title': 'A',
  'errors.some_code': 'B',
  'settings.x.y.help': 'C',
  'settings.screen.title': 'D',
  'trip.title': 'E',
  'trip.count_one': 'F',
  'trip.count_other': 'G',
  'trip.status.open': 'H',
  'chat.quickReply.hello': 'I',
  'chat.title': 'J',
  'console.a.nest': 'You have $t(seat.count, {"count": 2})',
  'seat.count_one': 'K',
  'seat.count_other': '$t(seat.word) x',
  'seat.word': 'L',
};
const keys = (source: string) => Object.keys(consoleStrings(made, [source]));
const ALWAYS = [
  'console.a.title',
  'errors.some_code',
  'settings.x.y.help',
  'console.a.nest',
  'seat.count_one',
  'seat.count_other',
  'seat.word',
];
const sorted = (list: string[]) => [...list].sort();

describe('the console’s strings', () => {
  it('always keeps its own keys, what they nest, and the families only the server names', () => {
    expect(sorted(keys(''))).toEqual(sorted(ALWAYS));
  });

  it.each([
    ["t('trip.title')", ['trip.title']],
    ["t('trip.count', { count })", ['trip.count_one', 'trip.count_other']],
    ['const key = `trip.status.${status}`;', ['trip.status.open']],
    ["t('chat.quickReply.' + code)", ['chat.quickReply.hello']],
    ["const START = 'trip.status.';", ['trip.status.open']],
  ])('keeps what %s asks for', (source, expected) => {
    expect(sorted(keys(source))).toEqual(sorted([...ALWAYS, ...expected]));
  });

  it('has every key a call of the console asks for, on the real catalogue', () => {
    // The catalogue as the file holds it: the import is already filtered for the tests (vitest.config.ts).
    const whole = JSON.parse(
      readFileSync(join(import.meta.dirname, '../../../packages/i18n/en.json'), 'utf8'),
    ) as Record<string, string>;
    const sources = consoleSources();
    const shipped = consoleStrings(whole, sources);
    const asked = sources.flatMap((text) =>
      [...text.matchAll(/\b(?:t|tk)\(\s*['"]([\w.]+)['"]/gu)].map((match) => match[1] as string),
    );
    expect(asked.length).toBeGreaterThan(400);
    expect(asked.filter((key) => !(key in shipped) && !(`${key}_other` in shipped))).toEqual([]);
    expect(Object.keys(shipped).length).toBeLessThan(Object.keys(whole).length * 0.6);
  });

  it('is what the component tests run on', () => {
    expect(Object.keys(en).filter((key) => key.startsWith('settings.about.'))).toEqual([]);
    expect(Object.hasOwn(en, 'common.cancel')).toBe(false);
    expect(Object.hasOwn(en, 'common.signOut')).toBe(true);
  });
});
