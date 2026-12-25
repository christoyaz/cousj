// Envoy keeps the request id Caddy made (design 01 §7.2, 08 §15.6, B50). Envoy treats a request that carries
// X-Forwarded-For as an outside one and replaces its X-Request-Id, so PostgREST's audit rows, Auth and the Edge
// Functions would see another id than the answer and the access log hold. `preserve_external_request_id: true` stops
// that. The vendored template is never edited (supabase-docker.test.ts pins it): infra/envoy/entrypoint.sh patches a
// copy with infra/envoy/request-id.sed and starts the vendored entrypoint on it. Needs `sh` and `sed`, as the host
// script tests do.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { repoRoot } from './lib/repo.ts';

const template = readFileSync(
  join(repoRoot, 'infra/supabase-docker/volumes/api/envoy/lds.template.yaml'),
  'utf8',
);
const entrypoint = join(repoRoot, 'infra/envoy/entrypoint.sh');
const sedScript = join(repoRoot, 'infra/envoy/request-id.sed');
const temp = mkdtempSync(join(tmpdir(), 'envoy-rid-'));
afterAll(() => {
  rmSync(temp, { recursive: true, force: true });
});

function run(dir: string, upstream: string) {
  const work = join(dir, 'work');
  const result = spawnSync('sh', [entrypoint], {
    encoding: 'utf8',
    env: {
      PATH: process.env['PATH'] ?? '',
      COUSJ_ENVOY_DIR: dir,
      COUSJ_ENVOY_UPSTREAM: upstream,
      COUSJ_ENVOY_WORK: work,
      COUSJ_ENVOY_SED: sedScript,
    },
  });
  return { ...result, work };
}

function stage(name: string, text: string): { dir: string; upstream: string } {
  const dir = join(temp, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'lds.template.yaml'), text);
  const upstream = join(dir, 'upstream.sh');
  // Stands in for the vendored entrypoint: it reads the template path it was given and prints the line.
  writeFileSync(upstream, `#!/bin/sh\necho "STARTED from ${join(dir, 'lds.template.yaml')}"\n`);
  chmodSync(upstream, 0o755);
  return { dir, upstream };
}

describe('the patch of the vendored Envoy template', () => {
  it('adds exactly one line, preserve_external_request_id: true, right after use_remote_address: true', () => {
    const patched = spawnSync('sed', ['-f', sedScript], { input: template, encoding: 'utf8' });
    expect(patched.status).toBe(0);
    const before = template.split('\n');
    const after = patched.stdout.split('\n');
    expect(after).toHaveLength(before.length + 1);
    const at = before.findIndex((line) => /^\s*use_remote_address: true$/.test(line));
    expect(at).toBeGreaterThan(0);
    const indent = /^(\s*)/.exec(before[at] ?? '')?.[1] ?? '';
    expect(after[at + 1]).toBe(`${indent}preserve_external_request_id: true`);
    expect(after.filter((_, index) => index !== at + 1)).toEqual(before);
  });

  it('is applied once: the vendored template has one use_remote_address line and no preserve line', () => {
    expect(template.match(/^\s*use_remote_address:/gm)).toHaveLength(1);
    expect(template).not.toContain('preserve_external_request_id');
    expect(template).not.toContain('generate_request_id');
  });
});

describe('the listener template the gateway mounts', () => {
  it('takes the patch: the line is added once', () => {
    const mounted = readFileSync(join(repoRoot, 'infra/envoy/lds.template.yaml'), 'utf8');
    const { dir, upstream } = stage('mounted-template', mounted);
    const result = run(dir, upstream);
    expect(result.status).toBe(0);
    const patched = readFileSync(join(result.work, 'lds.template.yaml'), 'utf8');
    expect(patched.match(/preserve_external_request_id: true/g)).toHaveLength(1);
  });
});

describe('infra/envoy/entrypoint.sh', () => {
  it('starts the vendored entrypoint on a patched copy, and leaves the original untouched', () => {
    const { dir, upstream } = stage('good', template);
    const result = run(dir, upstream);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('STARTED');
    expect(readFileSync(join(dir, 'lds.template.yaml'), 'utf8')).toBe(template);
    expect(readFileSync(join(result.work, 'lds.template.yaml'), 'utf8')).toContain(
      'preserve_external_request_id: true',
    );
    // The vendored entrypoint is pointed at the copy, not at the read-only original.
    expect(readFileSync(join(result.work, 'docker-entrypoint.sh'), 'utf8')).toContain(
      join(result.work, 'lds.template.yaml'),
    );
  });

  it('refuses to start when the patch did not apply (an upstream bump moved the line)', () => {
    const { dir, upstream } = stage(
      'moved',
      template.replace('use_remote_address: true', 'use_remote_address: false'),
    );
    const result = run(dir, upstream);
    expect(result.status).not.toBe(0);
    expect(result.stdout).not.toContain('STARTED');
    expect(result.stderr).toMatch(/preserve_external_request_id/);
  });
});

describe('the vendored entrypoint the wrapper redirects', () => {
  it('still reads the listener template from /etc/envoy/lds.template.yaml, the path the wrapper replaces', () => {
    const vendored = readFileSync(
      join(repoRoot, 'infra/supabase-docker/volumes/api/envoy/docker-entrypoint.sh'),
      'utf8',
    );
    expect(vendored).toContain('/etc/envoy/lds.template.yaml');
  });

  it('is not started by the wrapper when it no longer reads that path', () => {
    const { dir } = stage('moved-entrypoint', template);
    const upstream = join(dir, 'upstream-moved.sh');
    writeFileSync(upstream, '#!/bin/sh\necho "STARTED"\n');
    const result = run(dir, upstream);
    expect(result.status).not.toBe(0);
    expect(result.stdout).not.toContain('STARTED');
    expect(result.stderr).toMatch(/no longer reads/);
  });
});

describe('the staging overlay', () => {
  const compose = readFileSync(join(repoRoot, 'infra/compose/docker-compose.cousj.yml'), 'utf8');
  const block = compose.slice(compose.indexOf('\n  api-gw:'), compose.indexOf('\n  auth:'));

  it('starts api-gw through the wrapper and mounts its two files read-only', () => {
    expect(block).toContain("entrypoint: ['/bin/sh', '/cousj-envoy/entrypoint.sh']");
    expect(block).toContain('../envoy/entrypoint.sh:/cousj-envoy/entrypoint.sh:ro');
    expect(block).toContain('../envoy/request-id.sed:/cousj-envoy/request-id.sed:ro');
  });
});
