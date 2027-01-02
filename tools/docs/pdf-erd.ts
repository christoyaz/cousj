// The ERD of a PDF (design 09 §9.4). docs/generated/erd.md is one diagram of every table: right on a screen that
// zooms, unreadable on paper. The PDF draws it in parts, the tables in their order, each with its columns and the
// foreign keys it holds; a table of another part shows there as a bare box. erd.md itself is not changed.

/** How many columns and tables one part holds, so that its text stays readable on an A4 page. */
const MAX_COLUMNS = 45;
const MAX_TABLES = 8;

const DIAGRAM = /^```mermaid\nerDiagram\n([\s\S]*?)^```\n/m;

export function splitErd(markdown: string): string {
  const diagram = DIAGRAM.exec(markdown)?.[1];
  if (diagram === undefined) return markdown;
  const tables = [...diagram.matchAll(/^ {2}(\w+) \{\n(?: {4}.*\n)* {2}\}\n/gm)].map((found) => ({
    name: found[1] ?? '',
    block: found[0],
    columns: found[0].split('\n').length - 3,
  }));
  // A key is drawn with the table that holds it: the one at the end of its line.
  // A constraint's name is `<table>_<column>_fkey`: the column alone says the same in a third of the width.
  const keys = diagram
    .split('\n')
    .filter((line) => line.includes(' : "'))
    .map((line) => {
      const table = /(?:public|private|svc|wallet)_(\w+) : "/.exec(line)?.[1] ?? '';
      return line.replace(`"${table}_`, '"').replace(/_fkey"$/, '"');
    });
  const holder = (key: string): string => key.split(' : "')[0]?.trim().split(/\s+/).at(-1) ?? '';

  const parts: (typeof tables)[] = [];
  let columns = 0;
  for (const table of tables) {
    const part = parts.at(-1);
    if (part === undefined || part.length === MAX_TABLES || columns + table.columns > MAX_COLUMNS) {
      parts.push([table]);
      columns = table.columns;
    } else {
      part.push(table);
      columns += table.columns;
    }
  }
  const drawn = parts.map((part) => {
    const names = new Set(part.map((table) => table.name));
    const title = [...new Set([part[0]?.name, part.at(-1)?.name])].join(' to ');
    const body = [
      ...part.map((table) => table.block),
      ...keys.filter((key) => names.has(holder(key))).map((key) => `${key}\n`),
    ].join('');
    return `## ${title}\n\n\`\`\`mermaid\nerDiagram\n  direction LR\n${body}\`\`\`\n`;
  });
  return markdown.replace(DIAGRAM, () => drawn.join('\n'));
}
