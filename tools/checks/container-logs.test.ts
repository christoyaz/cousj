// Envoy logs no request (review-log X1-15, 01 §7.2): its access line carried the full path and query, so a photo's
// signed link, the sign-in code and the Realtime key reached the container's log. Caddy, the only way in, keeps the
// access log, redacted (caddyfile.test.ts). Our listener file is upstream's without its access_log block, and this
// test fails when an upstream bump changes anything else, so it is redone on purpose.
import { describe, expect, it } from 'vitest';
import { read } from './lib/repo.ts';

const upstream = read('infra/supabase-docker/volumes/api/envoy/lds.template.yaml').replace(
  /\r\n/g,
  '\n',
);
const ours = read('infra/envoy/lds.template.yaml').replace(/\r\n/g, '\n');
const compose = read('infra/compose/docker-compose.cousj.yml');

describe("Envoy's listeners", () => {
  it("are upstream's, less the access log and nothing else", () => {
    const block = /^ +access_log:\n(?:.*\n)*?(?=\n +route_config:)/m.exec(upstream)?.[0] ?? '';
    expect(block).toContain('StdoutAccessLog');
    expect(ours).toBe(upstream.replace(block, ''));
    expect(ours).not.toContain('access_log');
  });

  it('are the ones the gateway mounts', () => {
    const gateway = compose.slice(compose.indexOf('\n  api-gw:'), compose.indexOf('\n  auth:'));
    expect(gateway).toContain('- ../envoy/lds.template.yaml:/etc/envoy/lds.template.yaml:ro');
  });
});

describe("Storage's log (review-log X1-15)", () => {
  // On the pinned image (24 Dec 2026), a refused or failed request is logged with its path, the photo's object name
  // included, at warn and above; only fatal keeps request lines out.
  it('keeps no request line', () => {
    const storage = compose.slice(
      compose.indexOf('\n  storage:'),
      compose.indexOf('\n  imgproxy:'),
    );
    expect(storage).toMatch(/^ {6}LOG_LEVEL: fatal$/m);
  });
});

describe('image renditions (review-log X1-8, X1-15)', () => {
  // A signed photo link also opens Storage's render route, and imgproxy logs the object's path. X1 serves the stored
  // size as it is, so the route is off.
  it('are off, so no photo path reaches imgproxy', () => {
    const storage = compose.slice(
      compose.indexOf('\n  storage:'),
      compose.indexOf('\n  imgproxy:'),
    );
    expect(storage).toMatch(/^ {6}ENABLE_IMAGE_TRANSFORMATION: 'false'$/m);
  });
});
