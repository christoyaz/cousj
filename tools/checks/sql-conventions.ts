// The SQL conventions of design 09's SQL row and CLAUDE.md, checked on every migration (B03a): every table
// created in our schemas (public, private, svc, wallet) enables row level security in the same migration; every
// SECURITY DEFINER function or procedure has `set search_path = ''` and its own `revoke … from public,
// anon`; dynamic SQL goes only through format() with %I, %L (and %%) or a fixed string; every public and
// svc routine has its own `comment on`. A scan with no database: comments are dropped, string literals
// are masked (so no rule is read out of text) and routine bodies are set aside (review round 1, Codex).
// Usage: node tools/checks/sql-conventions.ts
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { read, repoRoot } from './lib/repo.ts';

const OURS = new Set(['public', 'private', 'svc', 'wallet']);
const COMMENTED = new Set(['public', 'svc']);
const PART = String.raw`(?:"[^"]+"|\w+)`;
const NAME = String.raw`(${PART}(?:\s*\.\s*${PART})?)`;

interface Scan {
  /** The text without comments; each literal is `'\0<n>'` (an empty one stays `''`), each body `$body<n>$`. */
  code: string;
  literals: string[];
  bodies: string[];
}

/** Drops comments and masks literals; with `bodies`, dollar-quoted text is set aside as a routine body. */
function scan(sql: string, bodies: boolean): Scan {
  const out: Scan = { code: '', literals: [], bodies: [] };
  let index = 0;
  while (index < sql.length) {
    const rest = sql.slice(index);
    const tag = /^\$(\w*)\$/.exec(rest)?.[0];
    if (rest.startsWith('--')) {
      const end = sql.indexOf('\n', index);
      index = end < 0 ? sql.length : end;
    } else if (rest.startsWith('/*')) {
      const end = sql.indexOf('*/', index + 2);
      index = end < 0 ? sql.length : end + 2;
    } else if (rest.startsWith("'")) {
      const literal = /^'((?:[^']|'')*)'?/.exec(rest);
      const text = literal?.[1] ?? '';
      out.code += text === '' ? "''" : `'\0${String(out.literals.push(text) - 1)}'`;
      index += literal?.[0].length ?? 1;
    } else if (tag !== undefined) {
      const end = sql.indexOf(tag, index + tag.length);
      const text = sql.slice(index + tag.length, end < 0 ? sql.length : end);
      out.code += bodies
        ? `$body${String(out.bodies.push(text) - 1)}$`
        : `'\0${String(out.literals.push(text) - 1)}'`;
      index = end < 0 ? sql.length : end + tag.length;
    } else {
      out.code += sql.charAt(index);
      index += 1;
    }
  }
  return out;
}

/** An object's identity: unquoted parts lower-cased, quoted parts kept; an unqualified name is in public. */
function identity(raw: string): { schema: string; full: string } {
  const parts = [...raw.matchAll(new RegExp(PART, 'g'))].map((match) => {
    const part = match[0];
    const quoted = part.startsWith('"');
    const name = quoted ? part.slice(1, -1) : part.toLowerCase();
    return { name, shown: quoted && !/^[a-z_][a-z0-9_]*$/.test(name) ? `"${name}"` : name };
  });
  const fallback = { name: 'public', shown: 'public' };
  const schema = parts.length === 2 ? (parts[0] ?? fallback) : fallback;
  const object = parts.length === 2 ? parts[1] : parts[0];
  return { schema: schema.name, full: `${schema.shown}.${object?.shown ?? ''}` };
}

/** How many times each identity (with its routine kind, when given) appears in the matches. */
function tally(code: string, pattern: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const match of code.matchAll(new RegExp(pattern, 'gi'))) {
    const kind =
      (match[2] === undefined ? '' : `${(match[1] ?? '').toLowerCase()}:`) +
      identity(match[2] ?? match[1] ?? '').full;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return counts;
}

/** Takes one from a tally; false when none is left. */
const take = (counts: Map<string, number>, key: string): boolean => {
  const left = counts.get(key) ?? 0;
  counts.set(key, left - 1);
  return left > 0;
};

/**
 * Dynamic SQL in a routine body: `||` anywhere in the executed expression, or anything but format() with
 * a template of %I, %L and %% only, or a fixed string. `grant execute` and `revoke execute` are skipped.
 */
function dynamicSql(body: string): 'concatenation' | 'unsafe' | undefined {
  const { code, literals } = scan(body, false);
  for (const match of code.matchAll(/\bexecute\b/gi)) {
    const before = code.slice(0, match.index).split(';').pop() ?? '';
    if (/\b(?:grant|revoke)\b/i.test(before)) continue;
    const end = code.indexOf(';', match.index);
    const expression = code
      .slice(match.index + match[0].length, end < 0 ? code.length : end)
      .trim();
    if (expression.includes('||')) return 'concatenation';
    // The template must be one whole literal: Postgres joins adjacent literals (round 2).
    const template = /^format\s*\(\s*'\0(\d+)'\s*[,)]/i.exec(expression)?.[1];
    if (template !== undefined) {
      if (/%[^IL]|%$/.test((literals[Number(template)] ?? '').replace(/%%/g, ''))) return 'unsafe';
    } else if (!/^(?:''|'\0\d+')(?:\s+using\b[^]*)?$/i.test(expression)) {
      return 'unsafe';
    }
  }
  return undefined;
}

/** The argument list that starts at the `(` at `open`, lower-cased with its spaces collapsed. */
function argumentList(code: string, open: number): string {
  let depth = 0;
  for (let index = open; index < code.length; index += 1) {
    if (code[index] === '(') depth += 1;
    if (code[index] === ')') depth -= 1;
    if (depth === 0)
      return code
        .slice(open, index + 1)
        .toLowerCase()
        .replace(/\s+/g, ' ');
  }
  return code.slice(open).toLowerCase();
}

export function checkSql(path: string, sql: string): string[] {
  const { code, bodies, literals } = scan(sql, true);
  const findings: string[] = [];

  const secured = tally(
    code,
    String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${NAME}\s+enable\s+row\s+level\s+security`,
  );
  for (const match of code.matchAll(
    new RegExp(
      String.raw`\bcreate\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?${NAME}`,
      'gi',
    ),
  )) {
    const table = identity(match[1] ?? '');
    if (OURS.has(table.schema) && !take(secured, table.full)) {
      findings.push(
        `${path}: table ${table.full} has no "alter table ${table.full} enable row level security" in this migration`,
      );
    }
  }

  const revokes = tally(
    code,
    String.raw`\brevoke\s+(?:all(?:\s+privileges)?|execute)\s+on\s+(function|procedure)\s+${NAME}\s*(?:\([^)]*\))?\s+from\s+public\s*,\s*anon\b`,
  );
  const comments = tally(code, String.raw`\bcomment\s+on\s+(function|procedure)\s+${NAME}`);
  // One argument list per name: a revoke or a comment names the routine, not its signature (round 2).
  const signatures = new Map<string, string>();
  for (const match of code.matchAll(
    new RegExp(
      String.raw`\bcreate\s+(?:or\s+replace\s+)?(function|procedure)\s+${NAME}\s*\(`,
      'gi',
    ),
  )) {
    const kind = (match[1] ?? '').toLowerCase();
    const routine = identity(match[2] ?? '');
    const key = `${kind}:${routine.full}`;
    const end = code.indexOf(';', match.index);
    const statement = code.slice(match.index, end < 0 ? code.length : end);
    const where = `${path}: ${kind} ${routine.full}`;
    const signature = argumentList(code, match.index + match[0].length - 1);
    const seen = signatures.get(key);
    if (seen === undefined) {
      signatures.set(key, signature);
    } else if (seen !== signature && seen !== '') {
      findings.push(`${where} is defined with two argument lists; give each routine its own name`);
      signatures.set(key, '');
    }
    if (/\bsecurity\s+definer\b/i.test(statement)) {
      if (!/\bset\s+search_path\s*(?:=|to)\s*''/i.test(statement)) {
        findings.push(`${where} is SECURITY DEFINER without set search_path = ''`);
      }
      if (!take(revokes, key)) {
        findings.push(
          `${where} is SECURITY DEFINER without "revoke … on ${kind} ${routine.full} … from public, anon"`,
        );
      }
    }
    // A body is dollar-quoted, or a single-quoted literal with its '' decoded (round 2).
    const body = [
      ...[...statement.matchAll(/\$body(\d+)\$/g)].map((ref) => bodies[Number(ref[1])] ?? ''),
      ...[...statement.matchAll(/'\0(\d+)'/g)].map((ref) =>
        (literals[Number(ref[1])] ?? '').replace(/''/g, "'"),
      ),
    ].join('\n');
    const dynamic = dynamicSql(body);
    if (dynamic === 'concatenation') {
      findings.push(`${where} builds dynamic SQL with || (use format() with %I and %L)`);
    } else if (dynamic === 'unsafe') {
      findings.push(`${where} builds dynamic SQL outside format() with %I and %L`);
    }
    if (COMMENTED.has(routine.schema) && !take(comments, key)) {
      findings.push(`${where} has no "comment on ${kind}"`);
    }
  }
  return findings;
}

/* v8 ignore next -- @preserve */
function main(): void {
  const dir = join(repoRoot, 'supabase', 'migrations');
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort();
  const findings = files.flatMap((file) =>
    checkSql(`supabase/migrations/${file}`, read(`supabase/migrations/${file}`)),
  );
  if (findings.length > 0) {
    console.error('sql-conventions: refused (design 09 §2.4, CLAUDE.md database rules)');
    for (const finding of findings) console.error(`  - ${finding}`);
    process.exit(1);
  }
  console.log(`sql-conventions: OK (${String(files.length)} migrations)`);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
