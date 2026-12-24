// What the first run of the iOS lane needs from the repository (B06): a build the app accepts. It needs no
// Mac to check. lib/env.ts is the app's parser; its two rules are repeated here (tools cannot import it).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';

const file = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');
const vars = (
  parse(file('codemagic.yaml')) as {
    workflows: { 'ios-sim-lane': { environment: { vars: Record<string, string> } } };
  }
).workflows['ios-sim-lane'].environment.vars;

describe('the iOS lane first run (B06)', () => {
  it('gives the e2e build the two public values the app starts with, and fictitious ones', () => {
    const url = new URL(vars['EXPO_PUBLIC_SUPABASE_URL'] ?? 'missing:');
    expect(url.protocol).toBe('https:');
    expect(url.hostname.endsWith('.test')).toBe(true);
    expect(vars['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY']).toMatch(/^sb_publishable_0+$/);
  });
});
