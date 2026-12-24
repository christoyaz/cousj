// The staging outsider check (PT-RT-01, the user: topic), proven against the local stack: the same code the
// staging run uses, with real sign-ins and a real Realtime. Needs `pnpm dev:up`. Usage: pnpm int:test
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { outsiderVerdict, runOutsiderCheck } from './realtime-outsider.ts';
import { targetOf } from './target.ts';

const API = process.env['SUPABASE_API_URL'] ?? 'http://127.0.0.1:54321';

function publishableKey(): string {
  const fromEnv = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  const out = execFileSync(
    process.execPath,
    [join(repoRoot, 'node_modules/supabase/dist/supabase.js'), 'status', '-o', 'json'],
    { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const key = (JSON.parse(out) as { PUBLISHABLE_KEY?: string }).PUBLISHABLE_KEY;
  if (key === undefined) throw new Error('supabase status: no publishable key (is the stack up?)');
  return key;
}

describe('the outsider check, live', () => {
  it('a member joins their own user: topic; another member, nobody and a public join are refused', async () => {
    const answers = await runOutsiderCheck(targetOf(API), publishableKey());
    expect(outsiderVerdict(answers)).toEqual([]);
  });
});
