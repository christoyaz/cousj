import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pseudoCatalogue, pseudoLocalize, tk } from './index.ts';

describe('pseudoLocalize: the en-XA-style pseudo-locale (05 §13.2)', () => {
  it('accents every letter, brackets the text and makes it at least 30 % longer', () => {
    const value = 'Offer a ride';
    const pseudo = pseudoLocalize(value);
    expect(pseudo.startsWith('[')).toBe(true);
    expect(pseudo.endsWith(']')).toBe(true);
    expect(pseudo).not.toMatch(/[A-Za-z]/);
    expect(pseudo.length).toBeGreaterThanOrEqual(Math.ceil(value.length * 1.3));
  });

  it('keeps interpolation placeholders and nested keys exactly as written', () => {
    const pseudo = pseudoLocalize('To {{campus}}, $t(common.verified) by {{time}}');
    expect(pseudo).toContain('{{campus}}');
    expect(pseudo).toContain('{{time}}');
    expect(pseudo).toContain('$t(common.verified)');
    expect(pseudo.replace(/\{\{\w+\}\}|\$t\([^)]*\)/g, '')).not.toMatch(/[A-Za-z]/);
  });

  it('leaves an empty string empty', () => {
    expect(pseudoLocalize('')).toBe('');
  });
});

describe('pseudoCatalogue', () => {
  it('keeps every key and pseudo-localises every value', () => {
    const pseudo = pseudoCatalogue({
      'home.offerRide': 'Offer a ride',
      'home.whereTo.title': 'Where to?',
    });
    expect(Object.keys(pseudo)).toEqual(['home.offerRide', 'home.whereTo.title']);
    expect(pseudo['home.offerRide']).toBe(pseudoLocalize('Offer a ride'));
  });
});

describe('tk: the key marker the i18n check reads (tools/checks/i18n.ts)', () => {
  it('returns its key unchanged', () => {
    expect(tk('home.offerRide')).toBe('home.offerRide');
  });
});

// JSON.parse keeps the last of two equal keys, so a key written twice (two branches adding the same sentence)
// would pass every other test with one sentence silently lost (B28's rebase onto the publish screens).
describe('en.json: each key once', () => {
  it('has no key written twice', () => {
    const text = readFileSync(fileURLToPath(new URL('./en.json', import.meta.url)), 'utf8');
    const keys = [...text.matchAll(/^\s*"((?:[^"\\]|\\.)*)"\s*:/gm)].map((m) => m[1]);
    const twice = keys.filter((key, i) => keys.indexOf(key) !== i);
    expect(twice).toEqual([]);
  });
});

// The console shows these under each setting. A database function reads each key below, so its help text must not
// say that nothing does.
describe('en.json: setting help for settings that are read', () => {
  it.each([
    'cancel.passenger_late_fee_pct',
    'late.full_refund_after_s',
    'late.half_refund_pct',
    'match.max_detour_s',
    'ratings.min_for_average',
    'release.t1_window',
    'release.t2_window',
    'wallet.enabled',
  ])('%s does not say it is unused', (key) => {
    const en = JSON.parse(
      readFileSync(fileURLToPath(new URL('./en.json', import.meta.url)), 'utf8'),
    ) as Record<string, string>;
    expect(en[`settings.${key}.help`]).toBeTruthy();
    expect(en[`settings.${key}.help`]).not.toMatch(
      /nothing uses it yet|no money moves yet|search and ride requests do not check it/i,
    );
  });
});
