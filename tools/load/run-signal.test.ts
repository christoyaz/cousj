// The real runner, as a process, with a stub in place of docker: a signal that would end it must not leave the
// staging token file behind (Christo, 25 Dec 2026: the token file is deleted after the run).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { realDeps } from './run.ts';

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
  it.each(['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT'] as const)(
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

describe('the real dependencies', () => {
  it('see a symbolic link as one (a stat would follow it) and a missing path as nothing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-link-'));
    try {
      writeFileSync(join(dir, 'real.json'), '{}');
      symlinkSync(join(dir, 'real.json'), join(dir, 'link.json'));
      const deps = realDeps();
      expect(deps.isLink(join(dir, 'link.json'))).toBe(true);
      expect(deps.isLink(join(dir, 'real.json'))).toBe(false);
      expect(deps.isLink(join(dir, 'missing.json'))).toBe(false);
      expect(deps.isFile(join(dir, 'link.json'))).toBe(true);
      expect(deps.isFile(dir)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the exit code of the real runner', () => {
  it('is 1 when a run is refused, and the reason is printed', async () => {
    const child = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { main, realDeps } from ${JSON.stringify(runUrl)}; main(['--target','https://example.test'], {}, realDeps());`,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let err = '';
    child.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString();
    });
    const code = await new Promise<number | null>((resolve) => {
      child.on('close', (exit) => {
        resolve(exit);
      });
    });
    expect(code).toBe(1);
    expect(err).toMatch(/^load: /);
  });
});
