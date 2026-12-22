// The readable summary of export-my-data (08 §20.10: "a JSON file plus a readable HTML summary"; B43 part 3a): one
// static page, no script, a policy that forbids any (default-src 'none'), every value escaped, one table per
// section of the export. A section that is an object (the account) is a two-column table of its fields; one that
// is a list of objects is a table with a header row; an empty list says so. A nested value is shown as JSON.

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function cell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return escapeHtml(JSON.stringify(value));
  return escapeHtml(String(value));
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function heading(key: string): string {
  const text = key.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function section(key: string, value: unknown): string {
  const title = `<h2>${escapeHtml(heading(key))}</h2>`;
  if (isRecord(value)) {
    const rows = Object.entries(value).map(
      ([name, v]) => `<tr><th>${escapeHtml(name)}</th><td>${cell(v)}</td></tr>`,
    );
    return `${title}<table>${rows.join('')}</table>`;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return `${title}<p>None.</p>`;
    // A list of anything but objects (not built today) is shown item by item, never dropped.
    if (!value.every(isRecord)) {
      return `${title}<ul>${value.map((item) => `<li>${cell(item)}</li>`).join('')}</ul>`;
    }
    const rows = value;
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    const head = `<tr>${columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr>`;
    const body = rows.map(
      (row) =>
        `<tr>${columns.map((c) => `<td>${Object.hasOwn(row, c) ? cell(row[c]) : ''}</td>`).join('')}</tr>`,
    );
    return `${title}<table>${head}${body.join('')}</table>`;
  }
  return `${title}<p>${cell(value)}</p>`;
}

/** The page: the format and time, then a section per key of the export that is not one of those two. */
export function summaryHtml(data: Record<string, unknown>): string {
  const sections = Object.entries(data)
    .filter(([key]) => key !== 'format' && key !== 'generated_at')
    .map(([key, value]) => section(key, value));
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`,
    '<title>Your CoUSJ data</title>',
    '<style>body{font-family:sans-serif;margin:1.5rem}table{border-collapse:collapse;margin-bottom:1rem}th,td{border:1px solid #ccc;padding:.25rem .5rem;text-align:start;vertical-align:top}</style>',
    '</head><body>',
    '<h1>Your CoUSJ data</h1>',
    `<p>Format ${cell(data.format)}, generated ${cell(data.generated_at)}. The full data is in cousj-export.json.</p>`,
    ...sections,
    '</body></html>',
  ].join('');
}
