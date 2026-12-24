// compose-guard (design 01 §5.4.3, §5.4.4; B16a): the rules of the staging and production stack that a
// review would otherwise have to re-check by eye. It reads the vendored upstream compose and our override as
// Compose merges them (infra/compose/docker-compose.yml includes both) and fails when:
// - a service of the merged stack has no profile, or one outside 01 §5.4.4's list;
// - an upstream service keeps upstream's image: our override pins every image by digest;
// - an image, or a FROM line of a built image, is not pinned by digest or is missing from images.lock;
// - a published port binds anything but 127.0.0.1, except Caddy's 80 and 443 (Docker-published ports
//   bypass ufw, 01 §5.4.3);
// - our override mounts a file of the release checkout read-write (state lives under COUSJ_DATA_DIR);
// - either file uses a YAML merge key (<<), an alias (other than the shared `logging` block), `extends`, or a
//   service that is not a plain mapping, a second YAML document or `include`: Compose follows them, this reader
//   does not, so a rule could be hidden;
// - the db command does not set the Postgres log settings of 01 §14.1 (DB_SETTINGS below), or sets log_statement
//   to anything but ddl.
// Usage: node tools/checks/compose-guard.ts
import { dirname, join } from 'node:path';
import {
  isMap,
  isNode,
  isPair,
  isScalar,
  isSeq,
  parseAllDocuments,
  parseDocument,
  visit,
  type Document,
} from 'yaml';
import { exists, read } from './lib/repo.ts';

export const UPSTREAM = 'infra/supabase-docker/docker-compose.yml';
export const OVERRIDE = 'infra/compose/docker-compose.cousj.yml';
export const WRAPPER = 'infra/compose/docker-compose.yml';
export const LOCK = 'infra/compose/images.lock';

export const PROFILES = [
  'core',
  'pooler',
  'studio',
  'edge',
  'routing',
  'observability',
  'backup',
  'idp-dev',
  'mockwallet',
  'waf',
];
/** The one service that may publish public ports, and the ports it may publish (01 §5.4.3). */
const EDGE_SERVICE = 'caddy';
const EDGE_PORTS = ['80', '443'];
const PINNED = /^[\w./-]+(?::[\w.-]+)?@sha256:[0-9a-f]{64}$/;

/**
 * The keys of a service's `healthcheck` that set how long Compose waits, in seconds. Only a key the file sets is
 * present, so `{ ...upstream, ...override }` is Compose's own merge of the two mappings.
 */
export interface Healthcheck {
  interval?: number;
  retries?: number;
  startPeriod?: number;
  /** `disable: true`: Compose runs no check, so `up --wait` waits for the container to run only. */
  disabled?: boolean;
  /** Durations the guard could not read, as `key value`, and a Compose tag on the mapping. */
  unreadable?: string[];
}

export interface Service {
  image?: string;
  build?: string;
  profiles: string[];
  ports: string[];
  /** true when the override replaces upstream's ports (`!override`), so upstream's never publish. */
  portsReplaced: boolean;
  volumes: string[];
  /** `privileged: true` and the namespace keys set to `host` (network_mode, pid, ipc, userns_mode). */
  hostPowers: string[];
  capAdd: string[];
  /** The `command` list, one word per item; empty when the service sets none or writes a shell string. */
  command: string[];
  /** false when the service writes a `command` that is not a plain list (a shell string, `!reset`). */
  commandReadable: boolean;
  /** true when the service sets an `env_file`, whose variables (PGOPTIONS) this reader cannot see. */
  envFile: boolean;
  /** The names of the `environment` variables (a map's keys, or a list's `NAME=value` names). */
  environment: string[];
  /** Their plain values, only for a variable written with a plain value (a `${...}` is not one); absent when none. */
  envValues?: Record<string, string>;
  /** true when the service sets an `entrypoint`, which would take the words of `command` as its own arguments. */
  entrypoint: boolean;
  /** The waiting keys of the service's own `healthcheck`; undefined when it sets none. */
  healthcheck?: Healthcheck;
}

const HOST_NAMESPACES = ['network_mode', 'pid', 'ipc', 'userns_mode'];
/** The one extra capability allowed, and to whom: Caddy binds 80 and 443 as a non-root process. */
const EDGE_CAPS = ['NET_BIND_SERVICE'];

function parse(text: string): Document {
  // Compose's merge tags (!override, !reset) are unknown to the YAML library; the nodes keep their tag.
  return parseDocument(text, { logLevel: 'error' });
}

function strings(node: unknown): string[] {
  if (!isSeq(node)) return [];
  return node.items.map((item) => (isScalar(item) ? String(item.value) : JSON.stringify(item)));
}

function environmentNames(node: unknown): string[] {
  if (isMap(node))
    return node.items.map((pair) => (isScalar(pair.key) ? String(pair.key.value) : '?'));
  return strings(node).map((item) => item.split('=')[0] ?? item);
}

/** The variables of an `environment` map or `NAME=value` list that carry a plain value (no `${...}` substitution). */
function environmentValues(node: unknown): Record<string, string> {
  const out = new Map<string, string>();
  // A tag (`!reset`, `!override`) on the map or on a value makes Compose drop or replace it: not a plain value.
  const tagged = (item: unknown): boolean =>
    typeof item === 'object' && item !== null && 'tag' in item && item.tag !== undefined;
  // The last entry of a name wins in Compose: one with no plain value takes the earlier plain one away.
  const put = (name: string, value: string | null): void => {
    if (name === '') return;
    if (value === null || value.includes('$')) out.delete(name);
    else out.set(name, value);
  };
  if (tagged(node)) return {};
  if (isMap(node)) {
    for (const pair of node.items) {
      if (isScalar(pair.key) && isScalar(pair.value))
        put(String(pair.key.value), tagged(pair.value) ? null : String(pair.value.value));
    }
  } else if (isSeq(node)) {
    for (const item of node.items) {
      // A tag on one item (`!reset NAME=value`) makes Compose drop that variable: no plain value for the name.
      if (tagged(item)) {
        put((isScalar(item) ? String(item.value) : '').split('=')[0] ?? '', null);
        continue;
      }
      const text = isScalar(item) ? String(item.value) : JSON.stringify(item);
      const at = text.indexOf('=');
      if (at > 0) put(text.slice(0, at), text.slice(at + 1));
      else put(text, null);
    }
  }
  return Object.fromEntries(out);
}

function commandReadable(node: unknown): boolean {
  if (node === undefined) return true;
  return isSeq(node) && node.tag === undefined && node.items.every((item) => isScalar(item));
}

/** Seconds in a Compose duration (`90s`, `1m30s`, `500ms`, `2h`); undefined when it is none of those. */
export function durationSeconds(value: string): number | undefined {
  if (!/^(\d+(\.\d+)?(ms|s|m|h))+$/.test(value)) return undefined;
  const unit = { ms: 0.001, s: 1, m: 60, h: 3600 } as const;
  let total = 0;
  for (const part of value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)) {
    total += Number(part[1]) * unit[part[2] as keyof typeof unit];
  }
  return total;
}

const shown = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : JSON.stringify(value);

/** `present`: the service writes a healthcheck key at all (a null or tagged scalar there is not a mapping to merge). */
function healthcheck(node: unknown, present: boolean): Healthcheck | undefined {
  if (!present) return undefined;
  if (!isMap(node)) return { unreadable: ['@notmap'] };
  const out: Healthcheck = {};
  const unreadable: string[] = [];
  // !reset drops upstream's mapping and !override replaces it whole (test included): neither is a key-by-key merge.
  if (typeof node.tag === 'string' && node.tag.startsWith('!')) unreadable.push(`@tag ${node.tag}`);
  const duration = (key: string): number | undefined => {
    const raw = node.get(key);
    if (raw === undefined) return undefined;
    const seconds = typeof raw === 'string' ? durationSeconds(raw) : undefined;
    if (seconds === undefined) unreadable.push(`${key} ${shown(raw)}`);
    return seconds;
  };
  const interval = duration('interval');
  if (interval !== undefined) out.interval = interval;
  const startPeriod = duration('start_period');
  if (startPeriod !== undefined) out.startPeriod = startPeriod;
  const retries = node.get('retries');
  if (typeof retries === 'number' && Number.isInteger(retries)) out.retries = retries;
  else if (retries !== undefined) unreadable.push(`retries ${shown(retries)}`);
  if (node.get('disable') === true) out.disabled = true;
  if (unreadable.length > 0) out.unreadable = unreadable;
  return out;
}

export function services(text: string): Map<string, Service> {
  const out = new Map<string, Service>();
  const root = parse(text).get('services', true);
  if (!isMap(root)) return out;
  for (const pair of root.items) {
    const name = isScalar(pair.key) ? String(pair.key.value) : '';
    const body = pair.value;
    if (!isMap(body)) continue;
    const map = body;
    const ports = map.get('ports', true);
    const health = healthcheck(map.get('healthcheck', true), map.has('healthcheck'));
    const envValues = environmentValues(map.get('environment', true));
    const image = map.get('image');
    const build = map.get('build');
    out.set(name, {
      ...(typeof image === 'string' ? { image } : {}),
      ...(typeof build === 'string' ? { build } : {}),
      profiles: strings(map.get('profiles', true)),
      ports: strings(ports),
      portsReplaced: isSeq(ports) && ports.tag === '!override',
      volumes: strings(map.get('volumes', true)),
      hostPowers: [
        ...(map.get('privileged') === true ? ['privileged: true'] : []),
        ...HOST_NAMESPACES.filter((key) => map.get(key) === 'host').map((key) => `${key}: host`),
      ],
      capAdd: strings(map.get('cap_add', true)),
      command: strings(map.get('command', true)),
      commandReadable: commandReadable(map.get('command', true)),
      envFile: map.has('env_file'),
      environment: environmentNames(map.get('environment', true)),
      ...(Object.keys(envValues).length === 0 ? {} : { envValues }),
      entrypoint: map.has('entrypoint'),
      ...(health === undefined ? {} : { healthcheck: health }),
    });
  }
  return out;
}

/**
 * The database service, and the Postgres log settings that must hold on its command line (01 §14.1, AR-7).
 * log_min_messages stays upstream's `fatal` here: the entrypoint starts the temporary init server with these flags,
 * and the init scripts run as postgres with `ALTER USER ... PASSWORD '...'`, which the image's log_statement=ddl would
 * write at any level below fatal (shown on the pinned image). deploy.sh raises it to `log` for the postgres database
 * after the init. auto_explain is preloaded by the image: its plans show bound values, so it is switched off.
 */
const DB_SERVICE = 'db';
export const DB_SETTINGS: ReadonlyArray<readonly [name: string, value: string, why: string]> = [
  ['log_min_messages', 'fatal', 'the init scripts hold the database password; 01 §14.1'],
  ['log_min_duration_statement', '1000', '01 §14.1'],
  ['log_parameter_max_length', '0', '01 §14.1, AR-7'],
  ['log_parameter_max_length_on_error', '0', '01 §14.1, AR-7'],
  ['auto_explain.log_parameter_max_length', '0', '01 §14.1, AR-7'],
  // A plan that auto_explain logs (the image's threshold is 10 s) shows a bound value inline in its Filter line.
  ['auto_explain.log_min_duration', '-1', '01 §14.1, AR-7'],
];
/**
 * The Auth service's log level (01 §12, 08 §19): at `info` GoTrue writes its sign-in events to the container log, and
 * those lines name the member. The override must set it to a plain `error`: at `warn` a refused sign-in's 4xx line still names the member.
 */
const AUTH_SERVICE = 'auth';
const AUTH_LOG_LEVELS = ['error'];

/** Set on the command line only to this value (the image's postgresql.conf already has it). */
const DB_LOG_STATEMENT = 'ddl';

/**
 * The server settings a Postgres command line sets, the last one winning as Postgres reads it:
 * `-c name=value`, `-cname=value` and `--name=value`.
 */
export function commandSettings(command: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const set = (text: string | undefined): void => {
    const at = text?.indexOf('=') ?? -1;
    if (text === undefined || at < 1) return;
    out.set(text.slice(0, at).trim().toLowerCase().replaceAll('-', '_'), text.slice(at + 1).trim());
  };
  command.forEach((word, index) => {
    if (word === '-c') set(command[index + 1]);
    else if (word.startsWith('-c') && word.length > 2) set(word.slice(2));
    else if (word.startsWith('--')) set(word.slice(2));
  });
  return out;
}

/**
 * The words of a command line that commandSettings cannot read with certainty: a single-dash word other than
 * `-c` and `-cNAME=VALUE` (Postgres reads `-Fc NAME=VALUE` as `-F -c NAME=VALUE`, which this reader would miss).
 */
export function unreadableWords(command: string[]): string[] {
  return command.filter((word) => /^-[^-]/.test(word) && !/^-c(?:.+=.*)?$/.test(word));
}

/**
 * What Compose follows and `services()` does not: a merge key (`<<`) or an alias can bring in a port, a mount or a
 * command that no rule sees; `extends` takes a service's keys from another file or service; a service that is an
 * alias or a scalar has no keys to read at all. The one alias allowed is the shared `logging` block, which holds no
 * rule's subject. Each finding names where it sits (`services.db`, `x-base`).
 */
export function unseenYaml(text: string, file: string, allowInclude = false): string[] {
  const findings: string[] = [];
  const doc = parse(text);
  const where = (path: readonly unknown[]): string =>
    path
      .map((node) => (isPair(node) && isScalar(node.key) ? String(node.key.value) : undefined))
      .filter((key): key is string => key !== undefined)
      .join('.');
  visit(doc, {
    Pair(_, pair, path) {
      const key = isScalar(pair.key) ? String(pair.key.value) : undefined;
      const here = where(path);
      if (key === '<<') {
        findings.push(
          `${file}: ${here === '' ? 'the top level' : here} uses a YAML merge key (<<), which compose-guard cannot read through`,
        );
      }
      if (key === 'extends' && here.split('.').length === 2 && here.startsWith('services.')) {
        findings.push(`${file}: ${here} uses extends, which compose-guard cannot read through`);
      }
    },
    Alias(_, alias, path) {
      const parent = path[path.length - 1];
      const key = isPair(parent) && isScalar(parent.key) ? String(parent.key.value) : '';
      // The merge key is reported once, by its own pair.
      if (key === 'logging' || key === '<<') return;
      const here = where(path);
      findings.push(
        `${file}: ${here} uses a YAML alias (*${alias.source}), which compose-guard cannot read through`,
      );
    },
  });
  // Compose reads a file with several documents, or loads other files with `include`; this reader sees one file.
  if (parseAllDocuments(text).length > 1) {
    findings.push(`${file}: has more than one YAML document, which compose-guard cannot read`);
  }
  if (!allowInclude && isMap(doc.contents) && doc.has('include')) {
    findings.push(`${file}: uses include, which compose-guard cannot read through`);
  }
  const root = doc.get('services', true);
  if (isMap(root)) {
    for (const pair of root.items) {
      if (isNode(pair.value) && isMap(pair.value)) continue;
      const name = isScalar(pair.key) ? String(pair.key.value) : '?';
      findings.push(
        `${file}: services.${name} is not a plain mapping (an alias or a scalar), so compose-guard cannot read it`,
      );
    }
  }
  return findings;
}

/**
 * The wrapper compose file (`infra/compose/docker-compose.yml`) is what Compose loads, and it must stay a bare
 * `include` of the two files this guard reads: a `services:` block there would be merged over them unseen.
 */
export function wrapperFindings(text: string, file: string): string[] {
  const doc = parse(text);
  const findings = unseenYaml(text, file, true);
  const root = doc.contents;
  if (!isMap(root)) return [`${file}: is not a mapping`, ...findings];
  for (const pair of root.items) {
    const key = isScalar(pair.key) ? String(pair.key.value) : '?';
    if (key !== 'name' && key !== 'include') {
      findings.push(
        `${file}: has a ${key} key; only name and include are allowed, so nothing is merged unseen`,
      );
    }
  }
  const paths = JSON.stringify((doc.toJS() as { include?: unknown }).include);
  const want = JSON.stringify([
    { path: ['../supabase-docker/docker-compose.yml', 'docker-compose.cousj.yml'] },
  ]);
  if (paths !== want) {
    findings.push(`${file}: include must list exactly the two stack files this guard reads`);
  }
  return findings;
}

export function lockLines(text: string): Set<string> {
  return new Set(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#')),
  );
}

/** The host address of a Compose short-syntax port ("127.0.0.1:8000:8000", "8000:8000"). */
export function portBinding(spec: string): { host: string; published: string } {
  // A Compose variable (`${EDGE_BIND_ADDRESS:-0.0.0.0}`) holds colons of its own: it is one part, the host.
  const parts = spec.replace(/\/(?:tcp|udp)$/, '').split(/:(?![^{]*\})/);
  if (parts.length >= 3) return { host: parts[0] ?? '', published: parts[1] ?? '' };
  return { host: '0.0.0.0', published: parts.length === 2 ? (parts[0] ?? '') : (parts[0] ?? '') };
}

export function fromLines(dockerfile: string): string[] {
  return dockerfile
    .split(/\r?\n/)
    .map((line) => /^\s*FROM\s+(\S+)/i.exec(line)?.[1])
    .filter((image): image is string => image !== undefined);
}

/** A deploy's `up --wait` starts every service at once, so the first probes find a busy host (13 containers, 2 CPUs). */
export const HEALTH_MIN_START_PERIOD = 30;
export const HEALTH_MIN_WINDOW = 120;
/** Compose's defaults for a key nobody sets. */
const HEALTH_DEFAULTS = { interval: 30, retries: 3, startPeriod: 0 } as const;

/**
 * What Compose waits before it calls a container unhealthy: failures count only after `start_period`, then `retries`
 * of them in a row, `interval` apart. The two files' mappings merge key by key, so the override may set one key.
 * Deploy 50810846294 failed because upstream's meta had no start period and 3 retries 5 s apart: 15 s.
 */
export function healthFindings(
  name: string,
  upstream: Healthcheck | undefined,
  override: Healthcheck | undefined,
): string[] {
  if (upstream === undefined && override === undefined) return [];
  const merged: Healthcheck = { ...upstream, ...override };
  if (merged.disabled === true) return [];
  const unreadable = [...(upstream?.unreadable ?? []), ...(override?.unreadable ?? [])];
  if (unreadable.includes('@notmap')) {
    return [
      `${name}: the healthcheck is not a plain mapping of keys, which this guard cannot read through`,
    ];
  }
  const tags = unreadable.filter((item) => item.startsWith('@tag '));
  if (tags.length > 0) {
    return [
      `${name}: the healthcheck carries the Compose tag ${tags[0]?.slice(5) ?? ''}, which this guard cannot read through`,
    ];
  }
  if (unreadable.length > 0) {
    return [
      `${name}: the healthcheck has a duration this guard cannot read (${unreadable.join(', ')})`,
    ];
  }
  const interval = merged.interval ?? HEALTH_DEFAULTS.interval;
  const retries = merged.retries ?? HEALTH_DEFAULTS.retries;
  const startPeriod = merged.startPeriod ?? HEALTH_DEFAULTS.startPeriod;
  const window = startPeriod + interval * retries;
  if (startPeriod >= HEALTH_MIN_START_PERIOD && window >= HEALTH_MIN_WINDOW) return [];
  return [
    `${name}: the healthcheck has start_period ${String(startPeriod)}s and a window of ${String(window)}s; it needs a start_period of at least ${String(HEALTH_MIN_START_PERIOD)}s and start_period + interval x retries of at least ${String(HEALTH_MIN_WINDOW)}s (a deploy starts 13 containers on 2 CPUs)`,
  ];
}

export function checkStack(
  upstream: Map<string, Service>,
  override: Map<string, Service>,
  lock: Set<string>,
  dockerfiles: Map<string, string | undefined>,
): string[] {
  const findings: string[] = [];
  const names = new Set([...upstream.keys(), ...override.keys()]);
  for (const name of [...names].sort()) {
    const up = upstream.get(name);
    const ours = override.get(name);
    if (ours === undefined) {
      findings.push(
        `${name}: upstream service with no entry in ${OVERRIDE} (profile and pinned image)`,
      );
      continue;
    }
    if (ours.profiles.length === 0) findings.push(`${name}: no profile (01 §5.4.4)`);
    for (const profile of ours.profiles) {
      if (!PROFILES.includes(profile)) findings.push(`${name}: unknown profile "${profile}"`);
    }
    if (ours.build !== undefined) {
      const dockerfile = dockerfiles.get(name);
      if (dockerfile === undefined) {
        findings.push(`${name}: builds from ${ours.build}, which has no Dockerfile`);
      } else {
        for (const image of fromLines(dockerfile)) {
          if (!PINNED.test(image)) findings.push(`${name}: FROM ${image} is not pinned by digest`);
          else if (!lock.has(image))
            findings.push(`${name}: FROM ${image} is missing from ${LOCK}`);
        }
      }
    } else if (ours.image === undefined) {
      findings.push(`${name}: no image pinned in ${OVERRIDE}`);
    } else if (!PINNED.test(ours.image)) {
      findings.push(`${name}: image ${ours.image} is not pinned by digest`);
    } else if (!lock.has(ours.image)) {
      findings.push(`${name}: image ${ours.image} is missing from ${LOCK}`);
    }
    // Host-level powers count from either file: Compose merges them, so the override cannot hide one.
    for (const power of [...(up?.hostPowers ?? []), ...ours.hostPowers]) {
      findings.push(
        power === 'privileged: true'
          ? `${name}: privileged: true gives the container the host (01 §5.4.3)`
          : `${name}: ${power} shares the host's namespace (01 §5.4.3)`,
      );
    }
    for (const cap of [...(up?.capAdd ?? []), ...ours.capAdd]) {
      if (!(name === EDGE_SERVICE && EDGE_CAPS.includes(cap))) {
        findings.push(`${name}: cap_add ${cap} (only Caddy's NET_BIND_SERVICE is allowed)`);
      }
    }
    for (const volume of [...(up?.volumes ?? []), ...ours.volumes]) {
      if (/docker\.sock|DOCKER_SOCKET/.test(volume)) {
        findings.push(`${name}: ${volume} mounts the Docker socket (01 §5.4.3)`);
      }
    }
    if (name === DB_SERVICE) {
      // Compose replaces a command, never merges it: the override's wins when it sets one.
      if (!ours.commandReadable) {
        findings.push(
          `${name}: the command in ${OVERRIDE} is not a plain list of words, so its settings cannot be read (01 §14.1, AR-7)`,
        );
      }
      // PGOPTIONS reaches every psql session of the image's init scripts, which run as postgres with the database
      // password: `-c log_min_messages=log` there would log it, past the command line's fatal.
      for (const variable of [...(up?.environment ?? []), ...ours.environment]) {
        if (variable === 'PGOPTIONS') {
          findings.push(
            `${name}: the environment sets PGOPTIONS, which can undo the command's log settings`,
          );
        }
      }
      if (up?.envFile === true || ours.envFile) {
        findings.push(
          `${name}: an env_file on the database could set PGOPTIONS, which this guard cannot read`,
        );
      }
      // An entrypoint, or a command that does not start with `postgres`, would wrap the words below and could
      // drop them: neither is allowed on the database (the image's own entrypoint runs `postgres` directly).
      if (up?.entrypoint === true || ours.entrypoint) {
        findings.push(`${name}: an entrypoint on the database could drop the command's settings`);
      }
      const base = up?.command ?? [];
      const effective = ours.command.length > 0 ? ours.command : base;
      if (effective.length > 0 && effective[0] !== 'postgres') {
        findings.push(
          `${name}: the command must start with postgres (not ${String(effective[0])})`,
        );
      }
      for (const word of unreadableWords(effective)) {
        findings.push(`${name}: command word ${word} cannot be read (use -c NAME=VALUE)`);
      }
      const settings = commandSettings(effective);
      for (const [setting, value, why] of DB_SETTINGS) {
        if (ours.commandReadable && settings.get(setting) !== value) {
          findings.push(`${name}: ${setting} is not ${value} on the command line (${why})`);
        }
      }
      const logStatement = settings.get('log_statement');
      if (ours.commandReadable && logStatement !== undefined && logStatement !== DB_LOG_STATEMENT) {
        findings.push(`${name}: log_statement is not ddl on the command line (01 §14.1)`);
      }
      // Upstream's own flags stay: a new vendored flag the override leaves out would be dropped silently.
      // The settings above are the one place the override differs on purpose (log_min_messages).
      if (ours.command.length > 0) {
        for (const [key, value] of commandSettings(base)) {
          if (DB_SETTINGS.some(([setting]) => setting === key)) continue;
          if (settings.get(key) !== value) {
            findings.push(
              `${name}: upstream's command sets ${key}=${value} and the override's command does not (Compose replaces a command)`,
            );
          }
        }
      }
    }
    if (
      name === AUTH_SERVICE &&
      !AUTH_LOG_LEVELS.includes(ours.envValues?.['GOTRUE_LOG_LEVEL'] ?? '')
    ) {
      findings.push(`${name}: GOTRUE_LOG_LEVEL is not error (01 §12, 08 §19)`);
    }
    if (name === AUTH_SERVICE && (up?.entrypoint === true || ours.entrypoint)) {
      findings.push(`${name}: an entrypoint on Auth could set its log level (01 §12, 08 §19)`);
    }
    // Compose keeps upstream's command when the override sets none, so upstream's counts too.
    if (
      name === AUTH_SERVICE &&
      (ours.command.length > 0 ||
        !ours.commandReadable ||
        (up?.command.length ?? 0) > 0 ||
        up?.commandReadable === false)
    ) {
      findings.push(`${name}: a command on Auth could set its log level (01 §12, 08 §19)`);
    }
    findings.push(...healthFindings(name, up?.healthcheck, ours.healthcheck));
    const ports = [...(ours.portsReplaced ? [] : (up?.ports ?? [])), ...ours.ports];
    for (const spec of ports) {
      const { host, published } = portBinding(spec);
      // Caddy serves HTTP/1.1 and HTTP/2 over TCP only (Caddyfile.tmpl `protocols h1 h2`): no UDP port.
      const publicEdge =
        name === EDGE_SERVICE && EDGE_PORTS.includes(published) && !spec.endsWith('/udp');
      if (host !== '127.0.0.1' && !publicEdge) {
        findings.push(`${name}: port ${spec} is published beyond 127.0.0.1 (01 §5.4.3)`);
      }
    }
    for (const volume of ours.volumes) {
      const [source = '', , mode = ''] = volume.split(':');
      if (source.startsWith('.') && !mode.split(',').includes('ro')) {
        findings.push(
          `${name}: ${volume} mounts a release file read-write (state goes under COUSJ_DATA_DIR)`,
        );
      }
    }
  }
  return findings;
}

/* v8 ignore next -- @preserve */
function main(): void {
  const upstream = services(read(UPSTREAM));
  const override = services(read(OVERRIDE));
  const dockerfiles = new Map<string, string | undefined>();
  for (const [name, service] of override) {
    if (service.build === undefined) continue;
    // Relative paths in the override resolve from the vendored directory (docker-compose.yml).
    const path = join(dirname(UPSTREAM), service.build, 'Dockerfile').split('\\').join('/');
    dockerfiles.set(name, exists(path) ? read(path) : undefined);
  }
  const findings = [
    ...unseenYaml(read(UPSTREAM), UPSTREAM),
    ...unseenYaml(read(OVERRIDE), OVERRIDE),
    ...wrapperFindings(read(WRAPPER), WRAPPER),
    ...checkStack(upstream, override, lockLines(read(LOCK)), dockerfiles),
  ];
  if (findings.length > 0) {
    console.error('compose-guard: failed (design 01 §5.4.3, §5.4.4)');
    for (const finding of findings) console.error(`  - ${finding}`);
    process.exit(1);
  }
  console.log(`compose-guard: OK (${String(override.size)} services)`);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
