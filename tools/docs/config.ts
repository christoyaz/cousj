// Configuration reference generator (CR, design 09 §9.2, §9.3): docs/generated/config-reference.md.
// B01b reads the comments of every .env.example; later steps add the app_settings defaults, the GUCs set
// by deploy.sh, the compose profiles, the Caddyfile variables, the EAS profiles and the feature flags.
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

const cell = (value: string): string => (value === '' ? '—' : value.replace(/\|/g, '\\|'));

/** A database setting that deploy.sh sets for the whole database, and where its value comes from. */
export interface Guc {
  name: string;
  source: string;
}

export function parseGucs(sh: string): Guc[] {
  const lines = sh.split(/\r?\n/).filter((line) => !/^\s*(?:#|--)/.test(line));
  const out: Guc[] = [];
  for (const line of lines) {
    const m = /alter database \w+ set ([a-z_][a-z0-9_.]*) = (:'\w+'|'[^']*')/.exec(line);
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

/** Each compose profile with the services that carry it (the services block only; comments are skipped). */
export function parseComposeProfiles(yml: string): ComposeProfile[] {
  const byProfile = new Map<string, string[]>();
  let service = '';
  for (const line of yml.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const s = /^ {2}([a-z][a-z0-9_-]*):\s*$/.exec(line);
    if (s !== null) service = s[1] as string;
    const p = /^ {4}profiles:\s*\[([^\]]*)\]/.exec(line);
    if (p === null || service === '') continue;
    for (const name of (p[1] as string)
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)) {
      byProfile.set(name, [...(byProfile.get(name) ?? []), service]);
    }
  }
  return [...byProfile.entries()]
    .map(([profile, services]) => ({ profile, services: services.sort() }))
    .sort((a, b) => a.profile.localeCompare(b.profile));
}

/** The profiles that preflight.sh refuses in production, read from its production branch. */
export function parseProductionRefusedProfiles(sh: string): string[] {
  const branch = /== production \]\]; then([\s\S]*?)\nfi(?:\n|$)/.exec(sh);
  const loop = branch === null ? null : /for profile in ([^;\n]+); do/.exec(branch[1] as string);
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
      for (const m of line.matchAll(/\{\$([A-Z][A-Z0-9_]*)\}/g)) {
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
    'Names and meaning only: values are never listed. They live in the hosts and in the password manager.',
    'The sections: the variables of each committed `.env.example`, the database settings `deploy.sh` sets,',
    'the compose profiles, the Caddyfile variables and the EAS build profiles.',
  ];
  for (const { file, text } of files) {
    lines.push('', `## \`${file}\``, '', '| Name | Notes |', '| --- | --- |');
    for (const entry of parseEnvExample(text))
      lines.push(`| \`${entry.name}\` | ${cell(entry.notes)} |`);
  }
  if (sources === undefined) return lines.join('\n') + '\n';

  const envNames = new Set(
    sources.envFiles.flatMap(({ text }) => parseEnvExample(text).map((e) => e.name)),
  );
  lines.push(
    '',
    '## Database settings set by `deploy.sh`',
    '',
    'Each is set once for the whole database (`alter database ... set`), so it reaches every session. Only a',
    'superuser may set them.',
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
    '`COMPOSE_PROFILES` in the host environment file picks the set that runs (01 §5.4.4).',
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
    '',
    '| Variable | Read in | Named in `.env.example` |',
    '| --- | --- | --- |',
  );
  for (const v of parseCaddyVariables(sources.caddyFiles))
    lines.push(
      `| \`${v.name}\` | ${v.files.map((f) => `\`${f}\``).join(', ')} | ${envNames.has(v.name) ? 'yes' : 'no (set by compose)'} |`,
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
