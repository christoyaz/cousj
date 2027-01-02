// Configuration reference generator (CR, design 09 §9.2, §9.3): docs/generated/config-reference.md.
// It reads the comments of every .env.example (B01b) and, from the files themselves (B16), the GUCs set by
// deploy.sh, the compose profiles, the Caddyfile variables and the EAS profiles. Not yet read: the
// app_settings defaults, the features.* defaults by phase and the EAS identifiers (see the page's introduction).
import { parseDocument } from 'yaml';
import { read, walk } from '../checks/lib/repo.ts';

export function parseEnvExample(text: string): { name: string; notes: string }[] {
  const entries: { name: string; notes: string }[] = [];
  let comments: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') {
      comments = [];
    } else if (line.startsWith('#')) {
      const text = line.replace(/^#+\s?/, '').trim();
      // Divider lines (`# -----`, `############`) and empty comment lines carry no note.
      if (!/^[-=#*_]*$/.test(text)) comments.push(text);
    } else {
      const name = /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1];
      if (name !== undefined) entries.push({ name, notes: comments.join(' ') });
      comments = [];
    }
  }
  return entries;
}

// Markdown reads <name> as an HTML tag and GitHub drops it (the PDFs keep it, by pdf-code.lua): escaped
// outside code spans.
const plain = (value: string): string =>
  value
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/<(?=[A-Za-z/!])/g, '\\<')))
    .join('');
const cell = (value: string): string => (value === '' ? '—' : plain(value).replace(/\|/g, '\\|'));

/** A database setting that deploy.sh sets for the whole database, and where its value comes from. */
export interface Guc {
  name: string;
  source: string;
}

export function parseGucs(sh: string): Guc[] {
  const lines = sh.split(/\r?\n/).filter((line) => !/^\s*(?:#|--)/.test(line));
  const out: Guc[] = [];
  for (const line of lines) {
    const m =
      /alter\s+(?:database\s+"?\w+"?|role\s+"?\w+"?|system)\s+set\s+([a-z_][a-z0-9_.]*)\s*(?:=|to)\s*(:'\w+'|'[^']*')/i.exec(
        line,
      );
    if (m === null) continue;
    const [, name, value] = m as unknown as [string, string, string];
    let source = `fixed value \`${value.slice(1, -1)}\``;
    if (value.startsWith(':')) {
      const variable = value.slice(2, -1);
      const origin = new RegExp(`^\\s*${variable}="\\$\\(env_get (\\w+)\\)"`, 'm').exec(sh);
      source =
        origin === null
          ? `a deploy.sh variable (\`${variable}\`)`
          : `the host environment file: \`${origin[1] ?? variable}\``;
    }
    out.push({ name, source });
  }
  return out;
}

export interface ComposeProfile {
  profile: string;
  services: string[];
}

/** Each compose profile with the services that carry it, read with the YAML parser (any list style). */
export function parseComposeProfiles(yml: string): ComposeProfile[] {
  const doc = parseDocument(yml, { logLevel: 'error' }).toJS() as {
    services?: Record<string, { profiles?: unknown } | null>;
  } | null;
  const byProfile = new Map<string, string[]>();
  for (const [service, def] of Object.entries(doc?.services ?? {})) {
    const profiles = def?.profiles;
    if (!Array.isArray(profiles)) continue;
    for (const name of profiles as unknown[]) {
      if (typeof name !== 'string') continue;
      byProfile.set(name, [...(byProfile.get(name) ?? []), service]);
    }
  }
  return [...byProfile.entries()]
    .map(([profile, services]) => ({ profile, services: services.sort() }))
    .sort((a, b) => a.profile.localeCompare(b.profile));
}

/** The services that no profile carries: the compose file must have none (every service has a profile). */
export function composeServicesWithoutProfile(yml: string): string[] {
  const doc = parseDocument(yml, { logLevel: 'error' }).toJS() as {
    services?: Record<string, { profiles?: unknown } | null>;
  } | null;
  return Object.entries(doc?.services ?? {})
    .filter(([, def]) => !Array.isArray(def?.profiles) || def.profiles.length === 0)
    .map(([service]) => service)
    .sort();
}

/** The profiles that preflight.sh refuses in production, read from its production branch. */
export function parseProductionRefusedProfiles(sh: string): string[] {
  // The loop opens its branch: preflight has other production branches, which say nothing about profiles.
  const loop = /== production \]\]; then\n\s*for profile in ([^;\n]+); do/.exec(sh);
  return loop === null ? [] : (loop[1] as string).trim().split(/\s+/);
}

export interface CaddyVariable {
  name: string;
  files: string[];
}

/** Every `{$NAME}` a Caddy file reads from the environment, with the files that read it. */
export function parseCaddyVariables(files: { file: string; text: string }[]): CaddyVariable[] {
  const byName = new Map<string, Set<string>>();
  for (const { file, text } of files) {
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*#/.test(line)) continue;
      for (const m of line.matchAll(/\{\$([A-Z][A-Z0-9_]*)(?::[^}]*)?\}/g)) {
        const name = m[1] as string;
        byName.set(name, (byName.get(name) ?? new Set<string>()).add(file));
      }
    }
  }
  return [...byName.entries()]
    .map(([name, set]) => ({ name, files: [...set].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface EasProfile {
  profile: string;
  appEnv: string;
  distribution: string;
  androidBuild: string;
}

interface EasFile {
  build?: Record<
    string,
    {
      distribution?: string;
      env?: Record<string, string>;
      android?: { buildType?: string };
    }
  >;
}

/** The build profiles of apps/mobile/eas.json: name, APP_ENV and how the build is distributed. */
export function parseEasProfiles(json: string): EasProfile[] {
  const build = (JSON.parse(json) as EasFile).build ?? {};
  return Object.entries(build).map(([profile, p]) => ({
    profile,
    appEnv: p.env?.['APP_ENV'] ?? '—',
    distribution: p.distribution ?? 'store',
    androidBuild: p.android?.buildType ?? 'default',
  }));
}

export interface ConfigSources {
  envFiles: { file: string; text: string }[];
  deploySh: string;
  preflightSh: string;
  composeYml: string;
  caddyFiles: { file: string; text: string }[];
  easJson: string;
}

export function renderConfigReference(
  files: { file: string; text: string }[],
  sources?: ConfigSources,
): string {
  const lines = [
    '<!-- GENERATED by tools/docs/config.ts: do not edit -->',
    '# Configuration reference',
    '',
    'Every setting that changes how CoUSJ runs, read from the files that hold it (design 01 §6.2, 09 §9.3).',
    'Names and meaning only: no secret and no host value is listed. They live in the hosts and in the',
    'password manager. The sections: the variables of each committed `.env.example`, the database settings',
    '`deploy.sh` sets, the compose profiles, the Caddyfile variables and the EAS build profiles. Not read yet:',
    'the `app_settings` defaults, the `features.*` defaults by phase, the EAS identifiers (05 §18), and, for',
    'each entry, who changes it, how, and its rotation runbook (09 §9.3).',
  ];
  for (const { file, text } of files) {
    lines.push('', `## \`${file}\``, '', '| Name | Notes |', '| --- | --- |');
    for (const entry of parseEnvExample(text))
      lines.push(`| \`${entry.name}\` | ${cell(entry.notes)} |`);
  }
  if (sources === undefined) return lines.join('\n') + '\n';

  const hostEnv = sources.envFiles.find((f) => f.file === 'infra/compose/.env.example');
  const envNames = new Set(parseEnvExample(hostEnv?.text ?? '').map((e) => e.name));
  lines.push(
    '',
    '## Database settings set by `deploy.sh`',
    '',
    'Each is set on every deploy for the whole database (`alter database ... set`) and applies from the next',
    'connection. Only a superuser may set them. Settings that come from elsewhere are not listed: the `db`',
    "service's `-c` flags in the compose file and the vendored `jwt.sql` init script (`app.settings.jwt_exp`).",
    '',
    '| Setting | Where its value comes from |',
    '| --- | --- |',
  );
  for (const guc of parseGucs(sources.deploySh))
    lines.push(`| \`${guc.name}\` | ${cell(guc.source)} |`);

  const refused = new Set(parseProductionRefusedProfiles(sources.preflightSh));
  lines.push(
    '',
    '## Compose profiles',
    '',
    '`COMPOSE_PROFILES` in the host environment file picks the set that runs (01 §5.4.4). `routing` is never',
    'typed there: `lib/common.sh` adds it once the routing graph is on the host.',
    '',
    '| Profile | Services | In production |',
    '| --- | --- | --- |',
  );
  for (const { profile, services } of parseComposeProfiles(sources.composeYml)) {
    const production = refused.has(profile) ? 'refused by preflight' : 'allowed';
    lines.push(
      `| \`${profile}\` | ${services.map((s) => `\`${s}\``).join(', ')} | ${production} |`,
    );
  }
  for (const name of [...refused].sort()) {
    if (!parseComposeProfiles(sources.composeYml).some((p) => p.profile === name))
      lines.push(`| \`${name}\` | not in the compose file | refused by preflight |`);
  }

  lines.push(
    '',
    '## Caddyfile variables',
    '',
    "Each `{$NAME}` is filled from the Caddy container's environment when it starts (01 §7.2).",
    '`console-local.Caddyfile` is the console test server of `pnpm e2e:console`, never run on a host.',
    '',
    '| Variable | Read in | Named in `infra/compose/.env.example` |',
    '| --- | --- | --- |',
  );
  for (const v of parseCaddyVariables(sources.caddyFiles))
    lines.push(
      `| \`${v.name}\` | ${v.files.map((f) => `\`${f}\``).join(', ')} | ${envNames.has(v.name) ? 'yes' : 'no'} |`,
    );

  lines.push(
    '',
    '## EAS build profiles',
    '',
    'From `apps/mobile/eas.json` (05 §18). `APP_ENV` picks the identifiers of the build.',
    '',
    '| Profile | `APP_ENV` | Distribution | Android build |',
    '| --- | --- | --- | --- |',
  );
  for (const p of parseEasProfiles(sources.easJson))
    lines.push(`| \`${p.profile}\` | \`${p.appEnv}\` | ${p.distribution} | ${p.androidBuild} |`);
  return lines.join('\n') + '\n';
}

/** docs/generated/config-reference.md as the sources say it should read now. */
export function generateConfigReference(): string {
  const envFiles = walk('.')
    .filter((path) => path.endsWith('.env.example'))
    .sort()
    .map((file) => ({ file, text: read(file) }));
  const caddyFiles = walk('infra/caddy')
    .filter((path) => /\.(?:caddy|tmpl)$|Caddyfile$/.test(path))
    .sort()
    .map((file) => ({ file, text: read(file) }));
  return renderConfigReference(envFiles, {
    envFiles,
    deploySh: read('infra/scripts/deploy.sh'),
    preflightSh: read('infra/scripts/preflight.sh'),
    composeYml: read('infra/compose/docker-compose.cousj.yml'),
    caddyFiles,
    easJson: read('apps/mobile/eas.json'),
  });
}
