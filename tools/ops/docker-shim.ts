// The stand-in `docker` of the local restore drill (tools/ops/restore-drill-local.ts). The host scripts of
// infra/scripts talk to the host's Compose project and to a restic repository in Azure; this turns those calls
// into ones against the local Supabase containers and a repository folder, and refuses every other call.
import { spawnSync } from 'node:child_process';

export interface Box {
  db: string;
  project: string;
  repo: string;
}

export type Call = { services: true } | { args: string[]; env?: Record<string, string> };

const refused = (args: string[]): never => {
  throw new Error(`docker ${args.join(' ')}: not part of the drill`);
};

export function translate(args: string[], box: Box): Call {
  if (args[0] === 'run') {
    const image = args.findIndex((arg) => /^restic\/restic:.+@sha256:/.test(arg));
    if (image === -1) return refused(args);
    return {
      args: [...args.slice(0, image), '-v', `${box.repo}:/repo`, ...args.slice(image)],
      env: { RESTIC_REPOSITORY: '/repo' },
    };
  }
  if (args[0] !== 'compose') return refused(args);
  const at = args.findIndex((arg) => ['exec', 'cp', 'config', 'stop'].includes(arg));
  const [verb, ...rest] = args.slice(at);
  if (at !== -1 && verb === 'exec' && rest[0] === '-T' && rest[1] === 'db') {
    return { args: ['exec', '-i', box.db, ...rest.slice(2)] };
  }
  const [from, to] = rest;
  if (at !== -1 && verb === 'cp' && from !== undefined && to?.startsWith('db:') === true) {
    return { args: ['cp', from, `${box.db}:${to.slice(3)}`] };
  }
  if (at !== -1 && verb === 'config' && rest[0] === '--services') return { services: true };
  if (at !== -1 && verb === 'stop') {
    const other = rest.find((name) => !name.endsWith(`_${box.project}`));
    if (other !== undefined) throw new Error(`${other} is not a container of the local stack`);
    return { args: ['stop', ...rest] };
  }
  return refused(args);
}

/** The running containers of the local stack. */
export function containers(docker: string, project: string): string[] {
  const filter = `label=com.supabase.cli.project=${project}`;
  const list = spawnSync(docker, ['ps', '--filter', filter, '--format', '{{.Names}}'], {
    encoding: 'utf8',
  });
  return list.stdout.split('\n').filter((name) => name !== '');
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  const docker = process.env['DRILL_DOCKER'] ?? '';
  const box: Box = {
    db: process.env['DRILL_DB'] ?? '',
    project: process.env['DRILL_PROJECT'] ?? '',
    repo: process.env['DRILL_REPO'] ?? '',
  };
  const call = translate(process.argv.slice(2), box);
  if ('services' in call) {
    const others = containers(docker, box.project).filter((name) => name !== box.db);
    process.stdout.write(`${['db', ...others].join('\n')}\n`);
  } else {
    const run = spawnSync(docker, call.args, {
      stdio: 'inherit',
      env: { ...process.env, ...call.env },
    });
    process.exitCode = run.status ?? 1;
  }
}
