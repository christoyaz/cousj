// A migration that re-creates a function copies its whole text. Copied from an older migration, it silently drops
// what a newer one added: "the later copy wins". So each migration after the exempt versions that creates or
// comments on a function an earlier one created, commented on, altered or dropped names the version it copied:
//   -- replaces: private.emit 20261217000500
// and that version must be the newest earlier one. One line per function; arguments are not part of the name, so a
// drop-then-create with new arguments needs it too. A scan with no database. It cannot prove the text was really
// copied from that migration (the critique still compares the two). Inside a `do` block it also reads a string
// that holds a routine statement: a fixed one counts like the statement; the template of a `format()` call is
// assumed to be built from the live function, so it only marks the function as touched (the critique checks it).
// Not seen, so left to the critique: a name built at run time, a text patched with pg_get_functiondef, `U&"…"`
// names, an unqualified name under another search_path, `rename to` and `set schema`, a `do` body in a plain
// string, aggregates, `E'…'` escapes, and a statement split over several strings. Run by migrations-order.ts.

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
  /** A comment, a string, a quoted name or a dollar quote runs to the end of the text. */
  unclosed: boolean;
}

const STATEMENT = new RegExp(
  String.raw`(?:^|;)\s*(?:create\s+(?:or\s+replace\s+)?|comment\s+on\s+|alter\s+|drop\s+)${ROUTINE}\b`,
  'i',
);

function scan(sql: string, inDo = false): Scan {
  const out: Scan = { code: '', built: '', comments: [], unclosed: false };
  /** A string: masked, unless it is a routine statement a `do` block runs. */
  const literal = (text: string): void => {
    // Its own comments and strings are set aside first, so the statement need not start the text.
    const statements = inDo ? scan(text).code : '';
    if (!STATEMENT.test(statements)) out.code += " '' ";
    else if (/\bformat\s*\(\s*$/i.test(out.code)) out.built += `; ${statements} ;`;
    else out.code += `; ${statements} ;`;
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
      out.unclosed ||= depth > 0;
      out.code += ' ';
    } else {
      const string = skip(/(?<![\w$])[eE]'(?:[^'\\]|\\[\s\S]|'')*'/y) ?? skip(/'(?:[^']|'')*'/y);
      if (string !== undefined) {
        literal(string.slice(string.indexOf("'") + 1, -1).replaceAll("''", "'"));
        continue;
      }
      const quoted = skip(/"(?:[^"]|"")*"/y) ?? skip(/[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*/y);
      if (quoted !== undefined) {
        out.code += quoted;
        continue;
      }
      // A whole string or quoted name was taken above: a quote left here is never closed.
      if (sql[index] === "'" || sql[index] === '"') {
        out.unclosed = true;
        break;
      }
      const tag = skip(/\$(?:[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$/y);
      if (tag === undefined) {
        out.code += sql.charAt(index);
        index += 1;
        continue;
      }
      const end = sql.indexOf(tag, index);
      out.unclosed ||= end < 0;
      const body = sql.slice(index, end < 0 ? sql.length : end);
      index = end < 0 ? sql.length : end + tag.length;
      if (/\bdo(?:\s+language\s+\w+)?\s*$/i.test(out.code)) {
        const inner = scan(body, true);
        out.code += `; ${inner.code} ;`;
        out.built += inner.built;
        out.unclosed ||= inner.unclosed;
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
  unclosed: boolean;
}

function parse(path: string, version: string, sql: string): Migration {
  const { code, built, comments, unclosed } = scan(sql);
  const read = (text: string): { alter: boolean; name: string }[] =>
    [...text.matchAll(DECLARES)].map((match) => ({
      alter: /^alter/i.test(match[0]),
      name: identity(match[1] ?? ''),
    }));
  // A pg_temp function lives for one session: nothing to copy from.
  const declared = read(code).filter((d) => !d.name.startsWith('pg_temp.'));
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
    unclosed,
  };
}

function findings(migration: Migration, newest: ReadonlyMap<string, string>): string[] {
  const { path, copies } = migration;
  const out: string[] = [];
  const named = new Set<string>();
  if (migration.unclosed) {
    out.push(`${path}: a comment, a string, a quoted name or a dollar quote is not closed`);
  }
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
        `${path}: ${name} is copied from ${version}, but the newest earlier definition is ${latest}: take its text (the live definition, if that one only patches, comments on, alters or drops it), re-apply your change, and write "-- replaces: ${name} ${latest}"`,
      );
    }
    named.add(name);
  }
  for (const name of [...copies].sort()) {
    const latest = newest.get(name);
    if (latest !== undefined && !named.has(name)) {
      out.push(
        `${path}: ${name} already exists, so add the line "-- replaces: ${name} ${latest}" after copying its text from that migration (the live definition, if that one only patches, comments on, alters or drops it)`,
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
