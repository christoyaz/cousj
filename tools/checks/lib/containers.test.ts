// The local Supabase stack's container names live in one place (B22): the CLI names them `supabase_<service>_<project_id>`,
// and `project_id` is in supabase/config.toml, so a renamed project is one change here, not eight copies.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AUTH_CONTAINER, DB_CONTAINER } from './containers.ts';
import { read, repoRoot } from './repo.ts';

function typescriptFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules') return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return typescriptFiles(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

describe('the local stack container names', () => {
  it('follow the project id of supabase/config.toml', () => {
    const project = /^project_id\s*=\s*"([^"]+)"/m.exec(read('supabase/config.toml'))?.[1] ?? '';
    expect(project).not.toBe('');
    expect(DB_CONTAINER).toBe(`supabase_db_${project}`);
    expect(AUTH_CONTAINER).toBe(`supabase_auth_${project}`);
  });

  it('are written out nowhere else under tools/', () => {
    const copies = typescriptFiles(join(repoRoot, 'tools'))
      .map((path) => relative(repoRoot, path).replaceAll('\\', '/'))
      .filter(
        (path) =>
          !['tools/checks/lib/containers.ts', 'tools/checks/lib/containers.test.ts'].includes(path),
      )
      // These two check the workflow's own text, which names the container.
      .filter(
        (path) => !['tools/ci/gate-wiring.test.ts', 'tools/ci/waf-lane.test.ts'].includes(path),
      )
      .filter((path) =>
        /supabase_(db|auth)_(cousj|\$\{)/.test(readFileSync(join(repoRoot, path), 'utf8')),
      );
    expect(copies).toEqual([]);
  });
});
