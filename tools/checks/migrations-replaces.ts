// A migration that re-creates a function copies its whole text. Copied from an older migration, it silently drops
// what a newer one added: "the later copy wins". So each migration after the exempt versions that creates or
// comments on a function an earlier one created, commented on, altered or dropped names the version it copied:
//   -- replaces: private.emit 20261217000500
// and that version must be the newest earlier one. One line per function; arguments are not part of the name, so a
// drop-then-create with new arguments needs it too. A scan with no database. It cannot prove the text was really
// copied from that migration (the critique still compares the two). Inside a `do` block it also reads a string
// that is a routine statement: a fixed one counts like the statement, one with `%` placeholders (built from the
// live function, so nothing can be stale) only marks the function as touched. A name that is itself built at run
// time, and a text patched with pg_get_functiondef, are not seen. Run by migrations-order.ts.

/** The newest version on main when the rule arrived: it and everything older are exempt, but still read. */
export const REPLACES_AFTER = '20261225302000';

const PART = String.raw`(?:"(?:[^"]|"")*"|[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*)`;
const NAME = String.raw`${PART}(?:\s*\.\s*${PART})?`;
const ROUTINE = String.raw`(?:function|procedure|routine)`;
const DECLARES = new RegExp(
  String.raw`\b(?:create\s+(?:or\s+replace\s+)?${ROUTINE}|comment\s+on\s+${ROUTINE}|alter\s+${ROUTINE})\s+(${NAME})`,
  'gi',
);
const DROPS = new RegExp(String.raw`\bdrop\s+${ROUTINE}\s+(?:if\s+exists\s+)?`, 'gi');
const DROPPED = new RegExp(String.raw`\s*(${NAME})\s*`, 'y');
const LINE = /^--\s*replaces\s*:/i;
const FORMAT = new RegExp(String.raw`^-- replaces: (${NAME}) (\d{14})$`);

/** An object's `schema.name`: unquoted parts lower-cased, quoted parts kept; unqualified means public. */
function identity(raw: string): string {
  const parts = [...raw.matchAll(new RegExp(PART, 'g'))].map(([part]) =>
    part.startsWith('"') ? part.slice(1, -1).replaceAll('""', '"') : part.toLowerCase(),
  );
  return parts.length === 2 ? parts.join('.') : `public.${parts[0] ?? ''}`;
}

interface Scan {
  /** The statements: no comments, strings or dollar-quoted text, except the body of a `do` block. */
  code: string;
  /** In a `do` block, the routine statements built from a `%` template. */
  built: string;
  /** The `--` comments outside strings and routine bodies. */
  comments: string[];
}

const STATEMENT = new RegExp(
  String.raw`^\s*(?:create\s+(?:or\s+replace\s+)?|comment\s+on\s+|alter\s+|drop\s+)${ROUTINE}\b`,
  'i',
);

function scan(sql: string, inDo = false): Scan {
  const out: Scan = { code: '', built: '', comments: [] };
  /** A string: masked, unless it is a routine statement a `do` block runs. */
  const literal = (text: string): void => {
    if (inDo && STATEMENT.test(text)) {
      if (text.includes('%')) out.built += `; ${text} ;`;
      else out.code += `; ${text} ;`;
    } else out.code += " '' ";
  };
  let index = 0;
  const skip = (pattern: RegExp): string | undefined => {
    pattern.lastIndex = index;
    const found = pattern.exec(sql)?.[0];
    if (found !== undefined) index += found.length;
    return found;
  };
  while (index < sql.length) {
    const comment = skip(/--[^\n\r]*/y);
    if (comment !== undefined) {
      out.comments.push(comment.trimEnd());
    } else if (sql.startsWith('/*', index)) {
      // Block comments nest in PostgreSQL.
      let depth = 0;
      do {
        if (skip(/\/\*/y) !== undefined) depth += 1;
        else if (skip(/\*\//y) !== undefined) depth -= 1;
        else index += 1;
      } while (depth > 0 && index < sql.length);
      out.code += ' ';
    } else {
      const string = skip(/(?<![\w$])[eE]'(?:[^'\\]|\\[\s\S]|'')*'?/y) ?? skip(/'(?:[^']|'')*'?/y);
      if (string !== undefined) {
        literal(string.slice(string.indexOf("'") + 1, -1).replaceAll("''", "'"));
        continue;
      }
      const quoted = skip(/"(?:[^"]|"")*"?/y) ?? skip(/[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*/y);
      if (quoted !== undefined) {
        out.code += quoted;
        continue;
      }
      const tag = skip(/\$(?:[A-Za-z_]\w*)?\$/y);
      if (tag === undefined) {
        out.code += sql.charAt(index);
        index += 1;
        continue;
      }
      const end = sql.indexOf(tag, index);
      const body = sql.slice(index, end < 0 ? sql.length : end);
      index = end < 0 ? sql.length : end + tag.length;
      if (/\bdo(?:\s+language\s+\w+)?\s*$/i.test(out.code)) {
        const inner = scan(body, true);
        out.code += `; ${inner.code} ;`;
        out.built += inner.built;
        out.comments.push(...inner.comments);
      } else {
        literal(body);
      }
    }
  }
  return out;
}

/** The names in each `drop function a(…), b(…)`. */
function dropped(code: string): string[] {
  const names: string[] = [];
  for (const drop of code.matchAll(DROPS)) {
    DROPPED.lastIndex = drop.index + drop[0].length;
    for (let found = DROPPED.exec(code); found !== null; found = DROPPED.exec(code)) {
      names.push(identity(found[1] ?? ''));
      let at = DROPPED.lastIndex;
      if (code[at] === '(') {
        let depth = 0;
        do {
          if (code[at] === '(') depth += 1;
          else if (code[at] === ')') depth -= 1;
          at += 1;
        } while (depth > 0 && at < code.length);
      }
      const comma = /\s*,/y;
      comma.lastIndex = at;
      if (comma.exec(code) === null) break;
      DROPPED.lastIndex = comma.lastIndex;
    }
  }
  return names;
}

interface Migration {
  path: string;
  version: string;
  /** The functions it creates or comments on: each needs a line when an earlier migration has touched it. */
  copies: Set<string>;
  /** Every function it creates, comments on, alters or drops. */
  touches: Set<string>;
  lines: string[];
}

function parse(path: string, version: string, sql: string): Migration {
  const { code, built, comments } = scan(sql);
  const read = (text: string): { alter: boolean; name: string }[] =>
    [...text.matchAll(DECLARES)].map((match) => ({
      alter: /^alter/i.test(match[0]),
      name: identity(match[1] ?? ''),
    }));
  const declared = read(code);
  return {
    path,
    version,
    copies: new Set(declared.filter((d) => !d.alter).map((d) => d.name)),
    touches: new Set([
      ...[...declared, ...read(built)].map((d) => d.name),
      ...dropped(code),
      ...dropped(built),
    ]),
    lines: comments.filter((comment) => LINE.test(comment)),
  };
}

function findings(migration: Migration, newest: ReadonlyMap<string, string>): string[] {
  const { path, copies } = migration;
  const out: string[] = [];
  const named = new Set<string>();
  for (const text of migration.lines) {
    const found = FORMAT.exec(text);
    if (found === null) {
      out.push(
        `${path}: cannot read "${text}" (the format is "-- replaces: <schema.name> <14-digit version>")`,
      );
      continue;
    }
    const name = identity(found[1] ?? '');
    const version = found[2] ?? '';
    const latest = newest.get(name);
    if (!copies.has(name)) {
      out.push(
        `${path}: "${text}" names a function this migration neither re-creates nor comments on`,
      );
    } else if (latest === undefined) {
      out.push(`${path}: "${text}" names a function no earlier migration defines`);
    } else if (version !== latest) {
      out.push(
        `${path}: ${name} is copied from ${version}, but the newest earlier definition is ${latest}: take that text, re-apply your change, and write "-- replaces: ${name} ${latest}"`,
      );
    }
    named.add(name);
  }
  for (const name of [...copies].sort()) {
    const latest = newest.get(name);
    if (latest !== undefined && !named.has(name)) {
      out.push(
        `${path}: ${name} already exists, so add the line "-- replaces: ${name} ${latest}" after copying its text from that migration`,
      );
    }
  }
  return out;
}

/** The problems with the `-- replaces:` lines of these migrations (path to SQL), in version order. */
export function replacesViolations(migrations: ReadonlyMap<string, string>): string[] {
  const parsed: Migration[] = [];
  for (const [path, sql] of migrations) {
    const version = /(?:^|\/)(\d{14})_[^/]*$/.exec(path)?.[1];
    // A file with another name is refused by migrations-order itself.
    if (version !== undefined) parsed.push(parse(path, version, sql));
  }
  parsed.sort((a, b) => a.version.localeCompare(b.version) || a.path.localeCompare(b.path));
  const newest = new Map<string, string>();
  const out: string[] = [];
  for (const migration of parsed) {
    if (migration.version > REPLACES_AFTER) out.push(...findings(migration, newest));
    for (const name of migration.touches) newest.set(name, migration.version);
  }
  return out;
}
