// B50 (design 08 §15.6): every Edge Function serves through `withRequestId`, so every answer carries an
// `x-request-id`. A function added later without it fails here, not in an incident.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from './lib/repo.ts';

const DIR = join(repoRoot, 'supabase', 'functions');
const functions = readdirSync(DIR).filter(
  (name) => !name.startsWith('_') && statSync(join(DIR, name)).isDirectory(),
);

describe('the request id on every Edge Function', () => {
  it('finds the functions', () => {
    expect(functions.length).toBeGreaterThanOrEqual(8);
  });

  it.each(functions)('%s serves through withRequestId under its own name', (name) => {
    const source = readFileSync(join(DIR, name, 'index.ts'), 'utf8');
    expect(source).toMatch(/import \{ withRequestId \} from '\.\.\/_shared\/request-id\.ts';/);
    expect(source).toMatch(new RegExp(`Deno\\.serve\\(\\s*withRequestId\\(\\s*'${name}'`));
  });
});
