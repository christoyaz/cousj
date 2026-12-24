// A value from a YAML source as one Markdown table cell: no pipe, newline or raw HTML tag can break out of it.
export const cell = (value: string): string =>
  value === ''
    ? '—'
    : value
        .replace(/\s*[\r\n]\s*/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/\|/g, '\\|')
        .replace(/</g, '&lt;');
