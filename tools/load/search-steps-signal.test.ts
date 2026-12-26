// The real stepped-search tool as a process, with a fake fetcher that is slow to answer: a signal that would end it
// must not leave the token file behind (Christo, 25 Dec 2026: the token file is deleted after the run), and a
// symbolic link is refused as the token file.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { personaNames } from './tokens.ts';

const stepsUrl = new URL('./search-steps.ts', import.meta.url).href;

const fixture = `
import { cli, realCliDeps } from ${JSON.stringify(stepsUrl)};
let said = false;
const fetcher = (url) => {
  if (url.includes('/campuses')) {
    return Promise.resolve({ status: 200, json: () => Promise.resolve([{ id: 'c-1', code: 'CFDSS' }]) });
  }
  if (!said) {
    said = true;
    process.stdout.write('ready\\n');
  }
  return new Promise((resolve) => {
    setTimeout(() => resolve({ status: 200, json: () => Promise.resolve({ mode: 'estimates_only', results: [{ trip_id: 't-1' }] }) }), 4000);
  });
};
process.exitCode = await cli(
  ['--api', 'https://api.cousj-staging.duckdns.org', '--tokens', process.env.TOKEN_FILE],
  { COUSJ_LOAD_APIKEY: 'public-key', COUSJ_STEPS_GO: 'yes' },
  {
    ...realCliDeps(),
    ...(process.env.FAIL_REMOVE ? { remove: () => { throw new Error('busy'); } } : {}),
    fetcher,
    now: () => new Date('2026-12-24T12:00:00Z'),
  },
);
`;

const rows = personaNames(40)
  .slice(0, 20)
  .map((user, i) => ({ user, token: `aaa${String(i)}.bbb${String(i)}.ccc${String(i)}` }));

const start = (tokens: string, extra: Record<string, string> = {}): ReturnType<typeof spawn> =>
  spawn(process.execPath, ['--input-type=module', '-e', fixture], {
    env: { ...process.env, TOKEN_FILE: tokens, ...extra },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const finish = (child: ReturnType<typeof spawn>): Promise<number | null> =>
  new Promise((resolve) => {
    child.on('close', (exit) => {
      resolve(exit);
    });
  });

describe('a signal during the stepped search run', () => {
  it.each(['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT'] as const)(
    'deletes the token file before the tool ends (%s)',
    async (signal) => {
      const dir = mkdtempSync(join(tmpdir(), 'cousj-steps-'));
      const tokens = join(dir, 'tokens.json');
      writeFileSync(tokens, JSON.stringify(rows));
      try {
        const child = start(tokens);
        child.stdout?.on('data', (chunk: Buffer) => {
          if (chunk.toString().includes('ready')) child.kill(signal);
        });
        const code = await finish(child);
        expect(existsSync(tokens)).toBe(false);
        expect(code).toBe(1);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    20_000,
  );

  it('deletes the token file when its output reader goes away mid-run (a closed pipe breaks the tool)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-steps-'));
    const tokens = join(dir, 'tokens.json');
    writeFileSync(tokens, JSON.stringify(rows));
    try {
      const child = start(tokens);
      child.stdout?.once('data', () => {
        child.stdout?.destroy();
      });
      const code = await finish(child);
      expect(code).not.toBe(0);
      expect(existsSync(tokens)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);

  it('says so, and still exits 1, when the delete fails inside the signal handler', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-steps-'));
    const tokens = join(dir, 'tokens.json');
    writeFileSync(tokens, JSON.stringify(rows));
    try {
      const child = start(tokens, { FAIL_REMOVE: '1' });
      let err = '';
      child.stderr?.on('data', (chunk: Buffer) => {
        err += chunk.toString();
      });
      child.stdout?.on('data', (chunk: Buffer) => {
        if (chunk.toString().includes('ready')) child.kill('SIGHUP');
      });
      const code = await finish(child);
      expect(code).toBe(1);
      expect(err).toMatch(/delete the token file by hand/);
      expect(existsSync(tokens)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);

  it('says so on stderr when the delete fails after stdout is gone (the exit hook cannot stay silent)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-steps-'));
    const tokens = join(dir, 'tokens.json');
    writeFileSync(tokens, JSON.stringify(rows));
    try {
      const child = start(tokens, { FAIL_REMOVE: '1' });
      let err = '';
      child.stderr?.on('data', (chunk: Buffer) => {
        err += chunk.toString();
      });
      child.stdout?.once('data', () => {
        child.stdout?.destroy();
      });
      const code = await finish(child);
      expect(code).not.toBe(0);
      expect(err).toMatch(/delete the token file by hand/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);

  it('exits 1 from the real command line when it refuses, with the reason on stderr and no request', async () => {
    const child = spawn(
      process.execPath,
      [new URL('./search-steps.ts', import.meta.url).pathname],
      {
        env: { PATH: process.env['PATH'] ?? '' },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let err = '';
    child.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString();
    });
    const code = await finish(child);
    expect(code).toBe(1);
    expect(err).toMatch(/^search-steps: /);
  }, 20_000);

  it('refuses a symbolic link as the token file with the real lstat, and deletes nothing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cousj-steps-'));
    const tokens = join(dir, 'tokens.json');
    writeFileSync(tokens, JSON.stringify(rows));
    try {
      const real = join(dir, 'real.json');
      writeFileSync(real, JSON.stringify(rows));
      const link = join(dir, 'link.json');
      symlinkSync(real, link);
      const child = start(link);
      let err = '';
      child.stderr?.on('data', (chunk: Buffer) => {
        err += chunk.toString();
      });
      const code = await finish(child);
      expect(code).toBe(1);
      expect(err).toMatch(/must not be a symbolic link/);
      expect(existsSync(real)).toBe(true);
      expect(existsSync(link)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
