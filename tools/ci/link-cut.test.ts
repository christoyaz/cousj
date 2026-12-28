import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';
import { API_CONTAINER, LINK_FLOWS, linkServer } from './link-cut.ts';

const servers: ReturnType<typeof linkServer>[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

async function serve(
  ok: boolean,
): Promise<{ get: (path: string) => Promise<number>; ran: string[][] }> {
  const ran: string[][] = [];
  const server = linkServer((args) => {
    ran.push(args);
    return ok;
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  return {
    ran,
    get: async (path) => (await fetch(`http://127.0.0.1:${String(port)}${path}`)).status,
  };
}

// The Android lane reaches the stack over adb, where airplane mode cuts nothing (offline/banner-and-queue.yaml).
describe('the link a flow may cut', () => {
  it('pauses the API gateway for /cut and lets it go for /restore', async () => {
    const { get, ran } = await serve(true);
    expect(await get('/cut')).toBe(200);
    expect(await get('/restore')).toBe(200);
    expect(ran).toEqual([
      ['pause', API_CONTAINER],
      ['unpause', API_CONTAINER],
    ]);
  });

  it('runs nothing for another path', async () => {
    const { get, ran } = await serve(true);
    expect(await get('/cut/everything')).toBe(404);
    expect(ran).toEqual([]);
  });

  it('says so when docker refuses, so the flow cannot go on as if cut', async () => {
    const { get } = await serve(false);
    expect(await get('/cut')).toBe(500);
  });

  it('is given to the two offline flows only', () => {
    expect(LINK_FLOWS).toEqual(['offline/banner-and-queue.yaml', 'offline/trip-card.yaml']);
    for (const name of LINK_FLOWS) {
      const flow = readFileSync(join(repoRoot, 'e2e/maestro', name), 'utf8');
      expect(flow, name).toContain('file: ../common/link.js');
      // By hand, with no link to cut, the flow still uses airplane mode.
      expect(flow, name).toContain('setAirplaneMode: enabled');
    }
  });

  // The hook runs after a good run too, and docker refuses to unpause a running container: the flow would fail.
  it('restores once in the flow itself, never again in its hook (the runner unpauses after it)', () => {
    for (const name of LINK_FLOWS) {
      const flow = readFileSync(join(repoRoot, 'e2e/maestro', name), 'utf8');
      expect(flow.split('STEP: restore'), name).toHaveLength(2);
      expect(flow.slice(0, flow.indexOf('\n---')), name).not.toContain('link.js');
    }
  });
});
