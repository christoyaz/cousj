// What Android 11 with three-button navigation showed (run 52243240956, PR 1305): the system's own Home button
// has the resource id `com.android.systemui:id/home` and is named "Home", so a flow that looks for `home` or taps
// "Home.*" finds the system's and not ours; and its refusal button says "Deny".
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', 'e2e', 'maestro');
const flows = readdirSync(ROOT, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.yaml'))
  .map((name) => [name, readFileSync(join(ROOT, name), 'utf8')] as const);

const offenders = (found: (text: string) => boolean) =>
  flows.filter(([, text]) => found(text)).map(([name]) => name);

describe('Maestro flows on Android 11', () => {
  it('reads the flows', () => {
    expect(flows.length).toBeGreaterThan(30);
  });

  it('never looks for the id "home", which the system’s Home button also has', () => {
    const bare = (text: string) =>
      [...text.matchAll(/\bid: '([^']*)'/g)].some(([, id = '']) => id.split('|').includes('home'));
    expect(offenders(bare)).toEqual([]);
  });

  it('never taps a "Home" text, which the system’s Home button also answers to', () => {
    expect(offenders((text) => /tapOn: 'Home\b/.test(text))).toEqual([]);
  });

  it('accepts "Deny" wherever it refuses a permission with "Don’t allow"', () => {
    expect(offenders((text) => text.includes("'Don.t allow'"))).toEqual([]);
  });
});
