// The Android lane reaches the local stack over adb, where airplane mode cuts nothing. A flow that needs the server
// gone asks this small server instead (e2e/maestro/common/link.js): it pauses the local API gateway, so requests
// stay unanswered until it is let go. It listens on this machine only, and the runner starts it for LINK_FLOWS only.
import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';

export const API_CONTAINER = 'supabase_kong_cousj';
export const LINK_PORT = 8092;
export const LINK_URL = `http://127.0.0.1:${String(LINK_PORT)}`;
export const LINK_FLOWS = ['offline/banner-and-queue.yaml', 'offline/trip-card.yaml'];

const docker = (args: string[]): boolean =>
  spawnSync('docker', args, { stdio: 'inherit', timeout: 60_000 }).status === 0;

export function linkServer(run: (args: string[]) => boolean = docker): Server {
  return createServer((request, response) => {
    const action = { '/cut': 'pause', '/restore': 'unpause' }[request.url ?? ''];
    if (action === undefined) response.statusCode = 404;
    else if (!run([action, API_CONTAINER])) response.statusCode = 500;
    response.end();
  });
}

if (import.meta.main) linkServer().listen(LINK_PORT, '127.0.0.1');
