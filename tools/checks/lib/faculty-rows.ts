// The rows of the faculty reference migration (B23), one per line, and the codes docs/design/campuses.json lists a
// campus as hosting.
export interface FacultyRow {
  code: string;
  name: string;
  kind: string;
  campus: string | null;
  sort: number;
}

const ROW =
  /^ {2}\('([A-Z0-9_]+)', '((?:[^']|'')+)', '(faculty|school|institute|service)', (?:'([A-Z-]+)'|null), (\d+)\),?$/gm;

export const facultyRows = (sql: string): FacultyRow[] =>
  [...sql.matchAll(ROW)].map(([, code = '', name = '', kind = '', campus, sort]) => ({
    code,
    name: name.replaceAll("''", "'"),
    kind,
    campus: campus ?? null,
    sort: Number(sort),
  }));

/** The faculty codes a campus's `faculties_hosted` text lists. */
export function hostedCodes(text: string): string[] {
  return text
    .replace(/\([^)]*\)/g, '')
    .split(/[,;]/)
    .map((item) =>
      item
        .trim()
        .replace(/^[A-Z]+ institutes (?=[A-Z])/, '')
        .replace(/^([A-Z][A-Za-z]{1,15}) [A-Z][\w ]* branch$/, '$1'),
    )
    .filter((item) => /^[A-Z][A-Za-z]{1,15}$/.test(item) && /[A-Z].*[A-Z]/.test(item));
}

/** The first campus, in the file's order, that lists the code. */
export function firstHost(
  campuses: readonly { code: string; faculties_hosted: string }[],
  code: string,
): string | undefined {
  return campuses.find((c) => hostedCodes(c.faculties_hosted).includes(code))?.code;
}
