import { describe, expect, it } from 'vitest';
import {
  checkStack,
  durationSeconds,
  fromLines,
  LOCK,
  lockLines,
  OVERRIDE,
  portBinding,
  type Service,
  services,
  UPSTREAM,
  unseenYaml,
  WRAPPER,
  wrapperFindings,
} from './compose-guard.ts';
import { read } from './lib/repo.ts';

const pin = (image: string): string => `${image}@sha256:${'a'.repeat(64)}`;

/**
 * The Postgres log settings of 01 §14.1: no bind values (auto_explain's own limit too), slow queries from 1 s,
 * and upstream's fatal kept so that the init scripts' passwords are not logged.
 */
const LOG_FLAGS =
  "'-c', 'log_min_messages=fatal', '-c', 'log_min_duration_statement=1000', '-c', 'log_parameter_max_length=0', '-c', 'log_parameter_max_length_on_error=0', '-c', 'auto_explain.log_parameter_max_length=0', '-c', 'auto_explain.log_min_duration=-1'";
/** A db command that keeps 01 §14.1. */
const DB_COMMAND = `['postgres', ${LOG_FLAGS}]`;

const upstream = services(`
services:
  api-gw:
    image: envoyproxy/envoy:v1
    ports:
      - \${API_GW_HTTP_PORT:-8000}:8000/tcp
  db:
    image: supabase/postgres:17
    command: ${DB_COMMAND}
`);
const bareUpstream = services(`
services:
  db:
    image: supabase/postgres:17
`);

describe('services (Compose merge tags kept)', () => {
  it('reads image, profiles, ports and whether the override replaces the ports', () => {
    const ours = services(`
services:
  api-gw:
    image: ${pin('envoyproxy/envoy:v1')}
    profiles: [core]
    ports: !override
      - 127.0.0.1:8000:8000
    depends_on: !reset {}
`);
    expect(ours.get('api-gw')).toEqual({
      image: pin('envoyproxy/envoy:v1'),
      profiles: ['core'],
      ports: ['127.0.0.1:8000:8000'],
      portsReplaced: true,
      volumes: [],
      hostPowers: [],
      capAdd: [],
      command: [],
      commandReadable: true,
      envFile: false,
      environment: [],
      entrypoint: false,
    });
  });

  it('reads the environment variable names of a map and of a list', () => {
    const ours = services(`
services:
  a:
    environment:
      PGOPTIONS: -c x=1
      B: 2
  b:
    environment: ['PGOPTIONS=-c x=1', C]
`);
    expect(ours.get('a')?.environment).toEqual(['PGOPTIONS', 'B']);
    expect(ours.get('b')?.environment).toEqual(['PGOPTIONS', 'C']);
  });

  it('reads a service command, one word per list item', () => {
    const ours = services(`
services:
  db:
    image: ${pin('supabase/postgres:17')}
    command: ['postgres', '-c', 'log_parameter_max_length=0']
`);
    expect(ours.get('db')?.command).toEqual(['postgres', '-c', 'log_parameter_max_length=0']);
  });
});

describe('unseenYaml (what the guard cannot read through)', () => {
  const file = 'x.yml';
  it('refuses a merge key, anywhere, and names where it is', () => {
    expect(
      unseenYaml(
        `
services:
  api-gw:
    <<: *base
    image: envoy
`,
        file,
      ),
    ).toEqual([
      'x.yml: services.api-gw uses a YAML merge key (<<), which compose-guard cannot read through',
    ]);
    expect(unseenYaml('x-base:\n  <<: {a: 1}\n', file)).toEqual([
      'x.yml: x-base uses a YAML merge key (<<), which compose-guard cannot read through',
    ]);
    // A merge key inside a nested map of a service (a healthcheck, a build) hides keys the same way.
    expect(unseenYaml('services:\n  db:\n    build:\n      <<: {x: 1}\n', file)).toEqual([
      'x.yml: services.db.build uses a YAML merge key (<<), which compose-guard cannot read through',
    ]);
  });

  it('refuses extends, and a service that is not a plain mapping', () => {
    expect(unseenYaml('services:\n  db:\n    extends:\n      file: other.yml\n', file)).toEqual([
      'x.yml: services.db uses extends, which compose-guard cannot read through',
    ]);
    expect(unseenYaml('services:\n  db: &d\n    image: x\n  api: *d\n', file)).toEqual([
      'x.yml: services.api uses a YAML alias (*d), which compose-guard cannot read through',
      'x.yml: services.api is not a plain mapping (an alias or a scalar), so compose-guard cannot read it',
    ]);
  });

  it("refuses an alias anywhere but the shared 'logging' block", () => {
    expect(
      unseenYaml(
        'x-logging: &logging\n  driver: json-file\nx-ports: &p [0.0.0.0:80:80]\nservices:\n  a:\n    logging: *logging\n    ports: *p\n',
        file,
      ),
    ).toEqual([
      'x.yml: services.a.ports uses a YAML alias (*p), which compose-guard cannot read through',
    ]);
  });

  it('refuses include and a second YAML document, which Compose reads and this guard does not', () => {
    expect(unseenYaml('include:\n  - other.yml\nservices: {}\n', file)).toEqual([
      'x.yml: uses include, which compose-guard cannot read through',
    ]);
    expect(unseenYaml('services: {}\n---\nservices:\n  a:\n    ports: [5432]\n', file)).toEqual([
      'x.yml: has more than one YAML document, which compose-guard cannot read',
    ]);
  });

  it('passes the stack files as they are', () => {
    expect(unseenYaml(read(UPSTREAM), UPSTREAM)).toEqual([]);
    expect(unseenYaml(read(OVERRIDE), OVERRIDE)).toEqual([]);
  });
});

describe('wrapperFindings (the file Compose loads)', () => {
  const file = 'w.yml';
  const good =
    'name: cousj\ninclude:\n  - path:\n      - ../supabase-docker/docker-compose.yml\n      - docker-compose.cousj.yml\n';
  it('passes the bare include of the two stack files, and the repository file', () => {
    expect(wrapperFindings(good, file)).toEqual([]);
    expect(wrapperFindings(read(WRAPPER), WRAPPER)).toEqual([]);
  });

  it('refuses a services block, another key, a third included file or a changed path', () => {
    expect(
      wrapperFindings(`${good}services:\n  db:\n    environment:\n      PGOPTIONS: -c x=1\n`, file),
    ).toEqual([
      'w.yml: has a services key; only name and include are allowed, so nothing is merged unseen',
    ]);
    expect(wrapperFindings(`${good.replace('name: cousj\n', '')}x-a: 1\n`, file)).toEqual([
      'w.yml: has a x-a key; only name and include are allowed, so nothing is merged unseen',
    ]);
    for (const text of [
      `${good}      - other.yml\n`,
      good.replace('docker-compose.cousj.yml', 'elsewhere.yml'),
      'include:\n  - docker-compose.cousj.yml\n',
    ]) {
      expect(wrapperFindings(text, file)).toEqual([
        'w.yml: include must list exactly the two stack files this guard reads',
      ]);
    }
  });
});

describe('portBinding', () => {
  it.each([
    ['127.0.0.1:8000:8000', '127.0.0.1', '8000'],
    ['0.0.0.0:443:443', '0.0.0.0', '443'],
    ['8000:8000/tcp', '0.0.0.0', '8000'],
    ['5432', '0.0.0.0', '5432'],
    ['${EDGE_BIND_ADDRESS:-0.0.0.0}:80:80', '${EDGE_BIND_ADDRESS:-0.0.0.0}', '80'],
    ['${EDGE_BIND_ADDRESS:-0.0.0.0}:443:443/tcp', '${EDGE_BIND_ADDRESS:-0.0.0.0}', '443'],
  ])('%s binds %s, published %s', (spec, host, published) => {
    expect(portBinding(spec)).toEqual({ host, published });
  });
});

describe('fromLines', () => {
  it('lists every FROM image, stage names left out', () => {
    expect(fromLines('FROM a:1@sha256:x AS build\nRUN true\nfrom b:2\n')).toEqual([
      'a:1@sha256:x',
      'b:2',
    ]);
  });
});

describe('checkStack (01 §5.4.3, §5.4.4)', () => {
  const lock = new Set([pin('envoyproxy/envoy:v1'), pin('supabase/postgres:17'), pin('caddy:2')]);
  const good = services(`
services:
  api-gw:
    image: ${pin('envoyproxy/envoy:v1')}
    profiles: [core]
    ports: !override
      - 127.0.0.1:8000:8000
  db:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
    command: ${DB_COMMAND}
    volumes:
      - \${COUSJ_DATA_DIR:?}/db:/var/lib/postgresql/data:Z
  caddy:
    build: ../caddy
    profiles: [edge]
    ports:
      - 0.0.0.0:80:80
      - 0.0.0.0:443:443
    volumes:
      - ../caddy/Caddyfile.tmpl:/etc/caddy/Caddyfile:ro
`);
  const dockerfiles = new Map([['caddy', `FROM ${pin('caddy:2')}\n`]]);

  it('passes a stack that keeps every rule', () => {
    expect(checkStack(upstream, good, lock, dockerfiles)).toEqual([]);
  });

  it('keeps the log level of Auth at error (01 §12, 08 §19)', () => {
    const auth = (environment: string): Map<string, Service> =>
      services(`
services:
  auth:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
    ${environment}
`);
    const run = (ours: Map<string, Service>): string[] =>
      checkStack(upstream, new Map([...good, ...ours]), lock, dockerfiles);
    const refused = 'auth: GOTRUE_LOG_LEVEL is not error (01 §12, 08 §19)';
    expect(run(auth('environment: { GOTRUE_LOG_LEVEL: error }'))).toEqual([]);
    expect(run(auth("environment: ['GOTRUE_LOG_LEVEL=error']"))).toEqual([]);
    expect(run(auth('environment: { GOTRUE_LOG_LEVEL: warn }'))).toEqual([refused]);
    expect(run(auth('environment: { GOTRUE_LOG_LEVEL: info }'))).toEqual([refused]);
    expect(run(auth('environment: { GOTRUE_LOG_LEVEL: debug }'))).toEqual([refused]);
    expect(run(auth('environment: { OTHER: x }'))).toEqual([refused]);
    expect(run(auth('environment: { GOTRUE_LOG_LEVEL: ${LEVEL:-error} }'))).toEqual([refused]);
  });

  it('does not take a level Compose would drop or replace for the one it sees (Auth log level, round 2)', () => {
    const auth = (body: string): Map<string, Service> =>
      services(`
services:
  auth:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
    ${body}
`);
    const run = (ours: Map<string, Service>): string[] =>
      checkStack(upstream, new Map([...good, ...ours]), lock, dockerfiles);
    const refused = 'auth: GOTRUE_LOG_LEVEL is not error (01 §12, 08 §19)';
    // A tag on the value or on the map: Compose removes or replaces it.
    expect(run(auth('environment: { GOTRUE_LOG_LEVEL: !reset error }'))).toEqual([refused]);
    expect(run(auth('environment: !reset { GOTRUE_LOG_LEVEL: error }'))).toEqual([refused]);
    expect(run(auth('environment: !override { GOTRUE_LOG_LEVEL: error }'))).toEqual([refused]);
    // A tag on one item of the list form: Compose drops that variable, so the level is not pinned.
    expect(run(auth('environment: [!reset GOTRUE_LOG_LEVEL=error]'))).toEqual([refused]);
    expect(run(auth('environment: [!override GOTRUE_LOG_LEVEL=error]'))).toEqual([refused]);
    // The same name twice in a list: the last one wins, and a last one with no plain value is not warn.
    expect(
      run(auth("environment: ['GOTRUE_LOG_LEVEL=error', 'GOTRUE_LOG_LEVEL=${LEVEL:-info}']")),
    ).toEqual([refused]);
    expect(run(auth("environment: ['GOTRUE_LOG_LEVEL=error', 'GOTRUE_LOG_LEVEL']"))).toEqual([
      refused,
    ]);
    expect(run(auth("environment: ['GOTRUE_LOG_LEVEL=info', 'GOTRUE_LOG_LEVEL=error']"))).toEqual(
      [],
    );
    // A command or an entrypoint could set the level itself before Auth starts.
    expect(
      run(auth('environment: { GOTRUE_LOG_LEVEL: error }\n    entrypoint: [sh, -c, "exec auth"]')),
    ).toEqual(['auth: an entrypoint on Auth could set its log level (01 §12, 08 §19)']);
    // The image has no entrypoint of its own, so a command is run as it is: `sh -c` could set the level too.
    expect(
      run(
        auth(
          'environment: { GOTRUE_LOG_LEVEL: error }\n    command: [sh, -c, "GOTRUE_LOG_LEVEL=info exec auth"]',
        ),
      ),
    ).toEqual(['auth: a command on Auth could set its log level (01 §12, 08 §19)']);
  });

  it('refuses a command the vendored Auth service carries, which Compose keeps when the override has none', () => {
    const withCommand = (command: string): Map<string, Service> =>
      services(`
services:
  auth:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
    ${command}
`);
    const ours = withCommand('environment: { GOTRUE_LOG_LEVEL: error }');
    const run = (up: Map<string, Service>): string[] =>
      checkStack(up, new Map([...good, ...ours]), lock, dockerfiles);
    const refused = ['auth: a command on Auth could set its log level (01 §12, 08 §19)'];
    expect(run(withCommand('command: [sh, -c, "GOTRUE_LOG_LEVEL=info exec auth"]'))).toEqual(
      refused,
    );
    // A shell string that cannot be read as words is refused too.
    expect(run(withCommand('command: sh -c "GOTRUE_LOG_LEVEL=info exec auth"'))).toEqual(refused);
    // No command upstream: nothing to refuse.
    expect(run(withCommand('environment: { OTHER: x }'))).toEqual([]);
  });

  it('refuses a db that does not switch parameter logging off (01 §14.1, AR-7)', () => {
    const withCommand = (command: string): Map<string, Service> =>
      services(`
services:
  db:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
    ${command}
`);
    const run = (ours: Map<string, Service>): string[] =>
      checkStack(bareUpstream, new Map([...good, ...ours]), lock, dockerfiles);
    // No setting: upstream's command, kept because the override says nothing.
    expect(run(withCommand(''))).toEqual([
      'db: log_min_messages is not fatal on the command line (the init scripts hold the database password; 01 §14.1)',
      'db: log_min_duration_statement is not 1000 on the command line (01 §14.1)',
      'db: log_parameter_max_length is not 0 on the command line (01 §14.1, AR-7)',
      'db: log_parameter_max_length_on_error is not 0 on the command line (01 §14.1, AR-7)',
      'db: auto_explain.log_parameter_max_length is not 0 on the command line (01 §14.1, AR-7)',
      'db: auto_explain.log_min_duration is not -1 on the command line (01 §14.1, AR-7)',
    ]);
    // Each setting wrong in turn: a hidden slow query, a password logged at init, bind values printed.
    const flag = (name: string, value: string): string =>
      LOG_FLAGS.replace(new RegExp(`'${name.replaceAll('.', '\\.')}=[^']*'`), `'${name}=${value}'`);
    for (const [name, value, want, why] of [
      ['log_min_messages', 'log', 'fatal', 'the init scripts hold the database password; 01 §14.1'],
      [
        'log_min_messages',
        'warning',
        'fatal',
        'the init scripts hold the database password; 01 §14.1',
      ],
      ['log_min_duration_statement', '-1', '1000', '01 §14.1'],
      ['log_min_duration_statement', '5000', '1000', '01 §14.1'],
      ['log_parameter_max_length', '-1', '0', '01 §14.1, AR-7'],
      ['log_parameter_max_length_on_error', '64', '0', '01 §14.1, AR-7'],
      ['auto_explain.log_parameter_max_length', '-1', '0', '01 §14.1, AR-7'],
      ['auto_explain.log_min_duration', '10000', '-1', '01 §14.1, AR-7'],
    ] as const) {
      expect(run(withCommand(`command: ['postgres', ${flag(name, value)}]`))).toEqual([
        `db: ${name} is not ${want} on the command line (${why})`,
      ]);
    }
    // The settings missing altogether (both auto_explain ones): the shape of the earlier command.
    expect(
      run(
        withCommand(
          "command: ['postgres', '-c', 'log_min_messages=fatal', '-c', 'log_min_duration_statement=1000', '-c', 'log_parameter_max_length=0', '-c', 'log_parameter_max_length_on_error=0']",
        ),
      ),
    ).toEqual([
      'db: auto_explain.log_parameter_max_length is not 0 on the command line (01 §14.1, AR-7)',
      'db: auto_explain.log_min_duration is not -1 on the command line (01 §14.1, AR-7)',
    ]);
    // A later "-c" that turns one back on wins in Postgres, so the last one counts.
    expect(
      run(withCommand(`command: ['postgres', ${LOG_FLAGS}, '-c', 'log_parameter_max_length=-1']`)),
    ).toEqual(['db: log_parameter_max_length is not 0 on the command line (01 §14.1, AR-7)']);
    // A shell string (not a list) cannot be read, so it is refused rather than guessed at.
    expect(
      run(withCommand('command: postgres -c log_parameter_max_length=0')).length,
    ).toBeGreaterThan(0);
    // PGOPTIONS (a map key or a list item) would let the init scripts' psql sessions log at a lower level.
    for (const environment of ['{PGOPTIONS: -c log_min_messages=log}', "['PGOPTIONS=-c x=1']"]) {
      expect(run(withCommand(`command: ${DB_COMMAND}\n    environment: ${environment}`))).toEqual([
        "db: the environment sets PGOPTIONS, which can undo the command's log settings",
      ]);
    }
    // An env_file could carry PGOPTIONS from a host file this guard cannot read.
    expect(run(withCommand(`command: ${DB_COMMAND}\n    env_file: [/opt/cousj/db.env]`))).toEqual([
      'db: an env_file on the database could set PGOPTIONS, which this guard cannot read',
    ]);
    // log_statement may be set here only to ddl (the image's own value); anything else hides or floods the log.
    for (const value of ['none', 'all', 'mod']) {
      expect(
        run(withCommand(`command: ['postgres', ${LOG_FLAGS}, '-c', 'log_statement=${value}']`)),
      ).toEqual(['db: log_statement is not ddl on the command line (01 §14.1)']);
    }
    expect(
      run(withCommand(`command: ['postgres', ${LOG_FLAGS}, '-c', 'log_statement=ddl']`)),
    ).toEqual([]);
    expect(run(withCommand(`command: ${DB_COMMAND}`))).toEqual([]);
    // Upstream's own command is enough when it carries both limits and the override sets none.
    expect(checkStack(upstream, new Map([...good, ...withCommand('')]), lock, dockerfiles)).toEqual(
      [],
    );
  });

  it('refuses a db command the guard cannot read, or one that drops an upstream flag', () => {
    const run = (command: string, up = upstream): string[] =>
      checkStack(
        up,
        new Map([
          ...good,
          ...services(`
services:
  db:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
    ${command}
`),
        ]),
        lock,
        dockerfiles,
      );
    const withFlag = services(`
services:
  db:
    image: supabase/postgres:17
    command: ['postgres', '-c', 'config_file=/etc/postgresql/postgresql.conf', ${LOG_FLAGS}]
`);
    const flags = `'-c', 'config_file=/etc/postgresql/postgresql.conf', ${LOG_FLAGS}`;
    // A shell string, and \`!reset\`: Compose would use them, the guard cannot read them, so even an upstream
    // command that carries both limits must not stand in for them.
    for (const command of ['command: postgres -c x=1', 'command: !reset []']) {
      expect(run(command, withFlag)).toEqual([
        'db: the command in infra/compose/docker-compose.cousj.yml is not a plain list of words, so its settings cannot be read (01 §14.1, AR-7)',
      ]);
    }
    // Grouped getopt flags: Postgres reads "-Fc NAME=VALUE" as "-F -c NAME=VALUE".
    expect(run(`command: ['postgres', ${flags}, '-Fc', 'log_parameter_max_length=-1']`)).toEqual([
      'db: command word -Fc cannot be read (use -c NAME=VALUE)',
    ]);
    // A wrapper: an entrypoint, or a command that starts with something other than postgres.
    expect(run(`command: ['postgres', ${flags}]\n    entrypoint: ['sh', '-c', 'exec x']`)).toEqual([
      "db: an entrypoint on the database could drop the command's settings",
    ]);
    expect(
      run(`command: ['sh', '-c', 'exec postgres -c log_parameter_max_length=-1 #', ${flags}]`),
    ).toEqual(['db: the command must start with postgres (not sh)']);
    // An upstream flag the override leaves out (a vendored bump) is a finding; one kept is not.
    expect(run(`command: ['postgres', ${LOG_FLAGS}]`, withFlag)).toEqual([
      "db: upstream's command sets config_file=/etc/postgresql/postgresql.conf and the override's command does not (Compose replaces a command)",
    ]);
    expect(run(`command: ['postgres', ${flags}]`, withFlag)).toEqual([]);
  });

  it('refuses an upstream service the override leaves out, and one with no profile', () => {
    const ours = services(`
services:
  api-gw:
    image: ${pin('envoyproxy/envoy:v1')}
    ports: !override
      - 127.0.0.1:8000:8000
`);
    expect(checkStack(upstream, ours, lock, new Map())).toEqual([
      'api-gw: no profile (01 §5.4.4)',
      `db: upstream service with no entry in ${OVERRIDE} (profile and pinned image)`,
    ]);
  });

  it('refuses an unknown profile, a tag-only image and an image missing from the lock', () => {
    const ours = services(`
services:
  api-gw:
    image: envoyproxy/envoy:v1
    profiles: [api]
    ports: !override
      - 127.0.0.1:8000:8000
  db:
    image: ${pin('supabase/postgres:18')}
    profiles: [core]
`);
    expect(checkStack(upstream, ours, lock, new Map())).toEqual([
      'api-gw: unknown profile "api"',
      'api-gw: image envoyproxy/envoy:v1 is not pinned by digest',
      `db: image ${pin('supabase/postgres:18')} is missing from ${LOCK}`,
    ]);
  });

  it("keeps upstream's public port when the override does not replace the list", () => {
    const ours = services(`
services:
  api-gw:
    image: ${pin('envoyproxy/envoy:v1')}
    profiles: [core]
    ports:
      - 127.0.0.1:8001:8001
  db:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
`);
    expect(checkStack(upstream, ours, lock, new Map())).toEqual([
      'api-gw: port ${API_GW_HTTP_PORT:-8000}:8000/tcp is published beyond 127.0.0.1 (01 §5.4.3)',
    ]);
  });

  it('allows public ports to Caddy alone, and only 80 and 443', () => {
    const ours = services(`
services:
  api-gw:
    image: ${pin('envoyproxy/envoy:v1')}
    profiles: [core]
    ports: !override
      - 0.0.0.0:8000:8000
  db:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
  caddy:
    build: ../caddy
    profiles: [edge]
    ports:
      - 0.0.0.0:443:443
      - 2019:2019
`);
    expect(checkStack(upstream, ours, lock, dockerfiles)).toEqual([
      'api-gw: port 0.0.0.0:8000:8000 is published beyond 127.0.0.1 (01 §5.4.3)',
      'caddy: port 2019:2019 is published beyond 127.0.0.1 (01 §5.4.3)',
    ]);
  });

  it('reads a bind-address variable as its own host: Caddy may publish 80 and 443 on it, nothing else may', () => {
    const ours = services(`
services:
  api-gw:
    image: ${pin('envoyproxy/envoy:v1')}
    profiles: [core]
    ports: !override
      - \${EDGE_BIND_ADDRESS:-127.0.0.1}:8000:8000
  db:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
  caddy:
    build: ../caddy
    profiles: [edge]
    ports:
      - \${EDGE_BIND_ADDRESS:-0.0.0.0}:80:80
      - \${EDGE_BIND_ADDRESS:-0.0.0.0}:443:443
      - \${EDGE_BIND_ADDRESS:-0.0.0.0}:2019:2019
`);
    expect(checkStack(upstream, ours, lock, dockerfiles)).toEqual([
      'api-gw: port ${EDGE_BIND_ADDRESS:-127.0.0.1}:8000:8000 is published beyond 127.0.0.1 (01 §5.4.3)',
      'caddy: port ${EDGE_BIND_ADDRESS:-0.0.0.0}:2019:2019 is published beyond 127.0.0.1 (01 §5.4.3)',
    ]);
  });

  it('refuses an unpinned or unlocked FROM line and a missing Dockerfile', () => {
    const findings = (dockerfile: string | undefined): string[] =>
      checkStack(upstream, good, lock, new Map([['caddy', dockerfile]]));
    expect(findings('FROM caddy:2 AS build\n')).toEqual([
      'caddy: FROM caddy:2 is not pinned by digest',
    ]);
    expect(findings(`FROM ${pin('caddy:3')}\n`)).toEqual([
      `caddy: FROM ${pin('caddy:3')} is missing from ${LOCK}`,
    ]);
    expect(findings(undefined)).toEqual(['caddy: builds from ../caddy, which has no Dockerfile']);
  });

  it("refuses host-level powers: privileged, the host's namespaces, extra capabilities, the Docker socket", () => {
    const up = services(`
services:
  api-gw:
    image: envoyproxy/envoy:v1
    privileged: true
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
  db:
    image: supabase/postgres:17
    command: ${DB_COMMAND}
`);
    const ours = services(`
services:
  api-gw:
    image: ${pin('envoyproxy/envoy:v1')}
    profiles: [core]
    network_mode: host
    pid: host
  db:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
    cap_add: [SYS_ADMIN]
    volumes:
      - \${DOCKER_SOCKET_LOCATION}:/var/run/docker.sock
  caddy:
    build: ../caddy
    profiles: [edge]
    cap_add: [NET_BIND_SERVICE]
`);
    expect(checkStack(up, ours, lock, dockerfiles)).toEqual([
      'api-gw: privileged: true gives the container the host (01 §5.4.3)',
      "api-gw: network_mode: host shares the host's namespace (01 §5.4.3)",
      "api-gw: pid: host shares the host's namespace (01 §5.4.3)",
      'api-gw: /var/run/docker.sock:/var/run/docker.sock:ro mounts the Docker socket (01 §5.4.3)',
      "db: cap_add SYS_ADMIN (only Caddy's NET_BIND_SERVICE is allowed)",
      'db: ${DOCKER_SOCKET_LOCATION}:/var/run/docker.sock mounts the Docker socket (01 §5.4.3)',
    ]);
  });

  it('refuses a UDP edge port and a long-syntax port, which the address rule cannot read', () => {
    const ours = services(`
services:
  api-gw:
    image: ${pin('envoyproxy/envoy:v1')}
    profiles: [core]
    ports: !override
      - target: 8000
        published: 8000
  db:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
  caddy:
    build: ../caddy
    profiles: [edge]
    ports:
      - 0.0.0.0:443:443/udp
`);
    expect(checkStack(upstream, ours, lock, dockerfiles)).toEqual([
      'api-gw: port {"target":8000,"published":8000} is published beyond 127.0.0.1 (01 §5.4.3)',
      'caddy: port 0.0.0.0:443:443/udp is published beyond 127.0.0.1 (01 §5.4.3)',
    ]);
  });

  it('refuses a read-write mount of a release file', () => {
    const ours = services(`
services:
  api-gw:
    image: ${pin('envoyproxy/envoy:v1')}
    profiles: [core]
    ports: !override
      - 127.0.0.1:8000:8000
  db:
    image: ${pin('supabase/postgres:17')}
    profiles: [core]
    volumes:
      - ./volumes/db/data:/var/lib/postgresql/data:Z
`);
    expect(checkStack(upstream, ours, lock, new Map())).toEqual([
      'db: ./volumes/db/data:/var/lib/postgresql/data:Z mounts a release file read-write (state goes under COUSJ_DATA_DIR)',
    ]);
  });
});

describe('durationSeconds (Compose durations)', () => {
  it('reads seconds, minutes, hours and their sequences, and refuses what it cannot read', () => {
    expect(durationSeconds('90s')).toBe(90);
    expect(durationSeconds('1m30s')).toBe(90);
    expect(durationSeconds('2m')).toBe(120);
    expect(durationSeconds('1h')).toBe(3600);
    expect(durationSeconds('500ms')).toBe(0.5);
    expect(durationSeconds('soon')).toBeUndefined();
    expect(durationSeconds('')).toBeUndefined();
  });
});

describe('health windows (a deploy waits for every healthcheck; 13 containers start together on 2 CPUs)', () => {
  const lock = new Set([pin('supabase/meta:1')]);
  const withCheck = (check: string): Map<string, Service> =>
    services(`
services:
  meta:
    image: ${pin('supabase/meta:1')}
    profiles: [core]
${check}
`);
  const bare = services(`
services:
  meta:
    image: supabase/meta:1
    healthcheck:
      test: ['CMD', 'true']
      interval: 5s
      timeout: 5s
      retries: 3
`);

  it("refuses upstream's healthcheck with no start period (the 15 s window that failed deploy 50810846294)", () => {
    expect(checkStack(bare, withCheck(''), lock, new Map())).toEqual([
      'meta: the healthcheck has start_period 0s and a window of 15s; it needs a start_period of at least 30s and start_period + interval x retries of at least 120s (a deploy starts 13 containers on 2 CPUs)',
    ]);
  });

  it("merges the override's keys over upstream's, so one key of the override is enough", () => {
    const ours = withCheck('    healthcheck:\n      start_period: 90s\n      retries: 10');
    expect(checkStack(bare, ours, lock, new Map())).toEqual([]);
  });

  it('refuses a start period under 30 s and a window under 120 s, each on its own', () => {
    const shortStart = withCheck('    healthcheck:\n      start_period: 20s\n      retries: 30');
    expect(checkStack(bare, shortStart, lock, new Map())).toEqual([
      'meta: the healthcheck has start_period 20s and a window of 170s; it needs a start_period of at least 30s and start_period + interval x retries of at least 120s (a deploy starts 13 containers on 2 CPUs)',
    ]);
    const shortWindow = withCheck('    healthcheck:\n      start_period: 60s\n      retries: 3');
    expect(checkStack(bare, shortWindow, lock, new Map())).toEqual([
      'meta: the healthcheck has start_period 60s and a window of 75s; it needs a start_period of at least 30s and start_period + interval x retries of at least 120s (a deploy starts 13 containers on 2 CPUs)',
    ]);
  });

  it("uses Compose's defaults for a key nobody sets (30 s interval, 3 retries, no start period)", () => {
    const noKeys = services(`
services:
  meta:
    image: supabase/meta:1
    healthcheck:
      test: ['CMD', 'true']
`);
    expect(checkStack(noKeys, withCheck(''), lock, new Map())).toEqual([
      'meta: the healthcheck has start_period 0s and a window of 90s; it needs a start_period of at least 30s and start_period + interval x retries of at least 120s (a deploy starts 13 containers on 2 CPUs)',
    ]);
  });

  it('refuses a Compose tag on a healthcheck: !reset and !override change what the merge keeps', () => {
    for (const tag of ['!reset', '!override']) {
      const tagged = withCheck(
        `    healthcheck: ${tag}\n      start_period: 90s\n      retries: 10`,
      );
      expect(checkStack(bare, tagged, lock, new Map())).toEqual([
        `meta: the healthcheck carries the Compose tag ${tag}, which this guard cannot read through`,
      ]);
    }
  });

  it('refuses a healthcheck that is not a mapping, such as `!reset null`', () => {
    for (const value of ['!reset null', '!reset', 'null']) {
      const odd = withCheck(`    healthcheck: ${value}`);
      expect(checkStack(bare, odd, lock, new Map())).toEqual([
        'meta: the healthcheck is not a plain mapping of keys, which this guard cannot read through',
      ]);
    }
  });

  it('refuses a duration it cannot read, and ignores a service whose healthcheck is switched off', () => {
    const odd = withCheck('    healthcheck:\n      start_period: soon');
    expect(checkStack(bare, odd, lock, new Map())).toEqual([
      'meta: the healthcheck has a duration this guard cannot read (start_period soon)',
    ]);
    const off = withCheck('    healthcheck:\n      disable: true');
    expect(checkStack(bare, off, lock, new Map())).toEqual([]);
  });
});

describe('the repository stack (B16a)', () => {
  it("keeps PostgREST's idle database connections for 30 minutes, the most its own lifetime allows (B101)", () => {
    const text = read(OVERRIDE);
    const rest = /^ {2}rest:\n([\s\S]*?)^ {2}\S/m.exec(text)?.[1] ?? '';
    // Under the `environment:` key of `rest` itself (a renamed key or another service would leave it inactive).
    const env = /^ {4}environment:\n((?: {6}.*\n)+)/m.exec(rest)?.[1] ?? '';
    expect(env).toMatch(/^ {6}PGRST_DB_POOL_MAX_IDLETIME: '1800'$/m);
    // Nothing else of PostgREST's is set here.
    expect(env.match(/^ {6}PGRST_\w+:/gm)).toEqual(['      PGRST_DB_POOL_MAX_IDLETIME:']);
  });

  it('gives every waited service a health window that survives a 13-container start (deploy 50810846294)', () => {
    const merged = (name: string): Service['healthcheck'] => {
      const up = services(read(UPSTREAM)).get(name)?.healthcheck;
      const ours = services(read(OVERRIDE)).get(name)?.healthcheck;
      return { ...up, ...ours };
    };
    // The services whose probes failed together in that deploy, and Realtime and the database beside them.
    for (const name of [
      'meta',
      'auth',
      'rest',
      'imgproxy',
      'functions',
      'api-gw',
      'storage',
      'studio',
      'realtime',
      'db',
    ]) {
      const check = merged(name);
      expect(check?.startPeriod ?? 0, `${name} start_period`).toBeGreaterThanOrEqual(90);
      expect(check?.retries ?? 3, `${name} retries`).toBeGreaterThanOrEqual(10);
    }
  });

  it('keeps every rule', () => {
    const override = services(read(OVERRIDE));
    const dockerfiles = new Map([['caddy', read('infra/caddy/Dockerfile')]]);
    expect(
      checkStack(services(read(UPSTREAM)), override, lockLines(read(LOCK)), dockerfiles),
    ).toEqual([]);
    expect([...override.keys()].filter((name) => override.get(name)?.build !== undefined)).toEqual([
      'caddy',
    ]);
  });

  it('sets Auth to log at error on the staging stack (01 §12)', () => {
    const auth = services(read(OVERRIDE)).get('auth');
    expect(auth?.envValues?.['GOTRUE_LOG_LEVEL']).toBe('error');
  });

  it('gives idp-dev to Keycloak alone and keeps Studio and Supavisor out of core', () => {
    const override = services(read(OVERRIDE));
    const byProfile = (profile: string): string[] =>
      [...override]
        .filter(([, service]) => service.profiles.includes(profile))
        .map(([name]) => name);
    expect(byProfile('idp-dev')).toEqual(['keycloak']);
    expect(byProfile('studio')).toEqual(['studio']);
    expect(byProfile('pooler')).toEqual(['supavisor']);
    expect(byProfile('edge')).toEqual(['caddy']);
  });

  it("keeps upstream's db flags and sets the Postgres log settings of 01 §14.1, AR-7", () => {
    const command = services(read(OVERRIDE)).get('db')?.command ?? [];
    expect(command).toContain('config_file=/etc/postgresql/postgresql.conf');
    // Upstream's own settings are all kept (checkStack enforces it on the real files too). log_min_messages stays
    // fatal: the init scripts run as postgres with the database password, and any lower level would write them.
    const upstreamDb = services(read(UPSTREAM)).get('db')?.command ?? [];
    expect(upstreamDb).toContain('log_min_messages=fatal');
    expect(command).toContain('log_min_messages=fatal');
    expect(command).toContain('log_min_duration_statement=1000');
    expect(command.some((word) => word.startsWith('log_statement'))).toBe(false);
    expect(command).toContain('log_parameter_max_length=0');
    expect(command).toContain('log_parameter_max_length_on_error=0');
    expect(command).toContain('auto_explain.log_parameter_max_length=0');
    expect(command).toContain('auto_explain.log_min_duration=-1');
  });

  it("turns off the self-host router's JWT check only while every function opts out of it", () => {
    const sections = read('supabase/config.toml').split(/^(?=\[)/m);
    const functions = sections.filter((section) => section.startsWith('[functions.'));
    expect(functions.length).toBeGreaterThan(0);
    for (const section of functions) expect(section).toMatch(/^verify_jwt = false$/m);
    expect(read(OVERRIDE)).toContain("      VERIFY_JWT: 'false'");
  });
});
