// psql on the local database (the Supabase CLI's container, as tools/checks/advisors.ts reaches it): one
// query that prints one JSON value. Local stack only (pnpm dev:up); never a staging or production host.
import { execFileSync } from 'node:child_process';
import { DB_CONTAINER } from '../checks/lib/containers.ts';

export { DB_CONTAINER };

export function psql(script: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: script, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
}

export function psqlJson(query: string): unknown {
  return JSON.parse(psql(`${query};\n`).trim());
}
