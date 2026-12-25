// The real runner, as a process, with a stub in place of docker: a signal that would end it must not leave the
// staging token file behind (Christo, 25 Dec 2026: the token file is deleted after the run).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const runUrl = new URL('./run.ts', import.meta.url).href;

const fixture = `
import { execFileSync } from 'node:child_process';
import { main, realDeps } from ${JSON.stringify(runUrl)};
const base = realDeps();
main(
  ['--target', 'https://api.cousj-staging.duckdns.org', '--staging', '--profile', 'staging',
   '--scenario', 'signed-in', '--tokens', process.env.TOKEN_FILE],
  { COUSJ_LOAD_APIKEY: 'k' },
  {
    ...base,
    now: () => new Date('2026-12-25T12:00:00Z'),
    exec: (_file, args) => {
      if (args[2] === 'run') {
        process.stdout.write('ready\\n');
        execFileSync('sleep', ['1']);
      }
    },
  },
);
`;

describe('a signal during a staging run', () => {
  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)(
    'does not end the runner before the token file is deleted (%s)',
    async (signal) => {
      const dir = mkdtempSync(join(tmpdir(), 'cousj-signal-'));
      const tokens = join(dir, 'tokens.json');
      writeFileSync(tokens, '{}');
      try {
        const child = spawn(process.execPath, ['--input-type=module', '-e', fixture], {
          env: { ...process.env, TOKEN_FILE: tokens },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const code = await new Promise<number | null>((resolve) => {
          child.stdout.on('data', (chunk: Buffer) => {
            if (chunk.toString().includes('ready')) child.kill(signal);
          });
          child.on('close', (exit) => {
            resolve(exit);
          });
        });
        expect(existsSync(tokens)).toBe(false);
        expect(code).toBe(0);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    20_000,
  );
});
