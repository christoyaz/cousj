// ops-health's wiring (design 01 §14.4, §14.5; B16a part 4): the function is served without the router's JWT
// check (it checks its own header token), the runtime gets the token, the environment and the release it
// reports, every compose call of the host scripts tells it which release runs, and the local function
// environment lists the token by name (B16a parts 4 and 4b; smoke.sh's check is tested in host-scripts.test.ts).
import { describe, expect, it } from 'vitest';
import { read } from './lib/repo.ts';

describe('ops-health wiring', () => {
  it('is served without the router JWT check, like the other functions', () => {
    expect(read('supabase/config.toml')).toMatch(/\[functions\.ops-health\]\nverify_jwt = false\n/);
  });

  it('the functions container gets the token, the environment and the release', () => {
    const compose = read('infra/compose/docker-compose.cousj.yml');
    const functions = compose.slice(compose.indexOf('\n  functions:'), compose.indexOf('\n  db:'));
    expect(functions).toContain('      OPS_HEALTH_TOKEN: ${OPS_HEALTH_TOKEN:-}');
    expect(functions).toContain('      APP_ENV: ${APP_ENV:?}');
    expect(functions).toContain('      COUSJ_RELEASE: ${COUSJ_RELEASE:-}');
  });

  it('every compose call of the host scripts names the release it runs', () => {
    expect(read('infra/scripts/lib/common.sh')).toMatch(
      /COUSJ_RELEASE="\$\{release##\*\/\}" docker compose --project-name cousj/,
    );
  });

  it("the functions container sees the backup job's status folder, read-only, and nothing else of the host (B17)", () => {
    const compose = read('infra/compose/docker-compose.cousj.yml');
    const functions = compose.slice(compose.indexOf('\n  functions:'), compose.indexOf('\n  db:'));
    expect(functions).toContain('      - ${COUSJ_DATA_DIR:?}/status:/home/deno/status:ro,z');
    expect(functions).toContain('      COUSJ_STATUS_DIR: /home/deno/status');
    // the backups folder holds database dumps: it is never mounted into a function
    const code = functions.replace(/^\s*#.*$/gm, '');
    expect(code).not.toMatch(/backups|COUSJ_ROOT|\/opt\/cousj/);
    const mounts = functions.split('\n').filter((line) => /^\s+- \$\{COUSJ_DATA_DIR/.test(line));
    // The staged functions, their packages (mounted where ../../../packages lands) and the status folder: nothing else.
    expect(mounts.map((line) => line.trim())).toEqual([
      '- ${COUSJ_DATA_DIR:?}/functions:/home/deno/functions:ro,z',
      '- ${COUSJ_DATA_DIR:?}/functions/_packages:/home/packages:ro,z',
      '- ${COUSJ_DATA_DIR:?}/status:/home/deno/status:ro,z',
    ]);
    for (const mount of mounts) expect(mount).toMatch(/:ro,z$/);
  });

  it('deploy.sh makes the status folder, and the writer and the reader use the same two names', () => {
    expect(read('infra/scripts/deploy.sh')).toMatch(
      /mkdir -p "\$data_dir"\/\{[a-z,-]*\bstatus\b[a-z,-]*\}/,
    );
    const writer = read('infra/scripts/backup.sh');
    expect(writer).toContain('status_put "$status_dir" backup_ok "$stamp"');
    expect(read('infra/scripts/lib/backup.sh')).toContain('status_put "$dir" disk ');
    const reader = read('supabase/functions/ops-health/host.ts');
    expect(reader).toContain("text('backup_ok')");
    expect(reader).toContain("text('disk')");
  });

  it('the local function environment lists the token by name only', () => {
    expect(read('supabase/functions/.env.example')).toMatch(/^OPS_HEALTH_TOKEN=$/m);
  });
});
