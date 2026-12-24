// The faculty rows of the reference migration (B23) against their source,
// docs/design/campuses.json (02 §6.1.9, §14.1; DQ-5). Every faculty, school or institute is hosted by the campus
// it names, the first that campuses.json's `faculties_hosted` lists it at; a PSG service names no campus (02 §14.3). The codes keep
// the table's own check, so a code is always safe as the i18n key's suffix (`faculty.<code>`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { facultyRows, hostedCodes } from './lib/faculty-rows.ts';
import { repoRoot } from './lib/repo.ts';

const source = JSON.parse(readFileSync(join(repoRoot, 'docs/design/campuses.json'), 'utf8')) as {
  campuses: { code: string; faculties_hosted: string }[];
};
const MIGRATION = 'supabase/migrations/20261223080000_b23_faculty_rows.sql';
const sql = readFileSync(join(repoRoot, MIGRATION), 'utf8');
const seed = facultyRows(sql);

const upper = (codes: string[]): string[] => codes.map((code) => code.toUpperCase());

describe('the faculty seed (02 §6.1.9, §14.1)', () => {
  it('seeds the faculties, schools, institutes and PSG services, each code once, in order', () => {
    // Every row the statement lists was read.
    expect(seed).toHaveLength(sql.split('\n').filter((line) => line.startsWith("  ('")).length);
    expect(seed).toHaveLength(39);
    const kinds = new Set(seed.map((f) => f.kind));
    expect([...kinds].sort()).toEqual(['faculty', 'institute', 'school', 'service']);
    expect(new Set(seed.map((f) => f.code)).size).toBe(seed.length);
    expect(seed.map((f) => f.sort)).toEqual(seed.map((_, i) => i + 1));
  });

  it.each(seed.map((f) => [f.code, f] as const))('%s keeps the table rules', (_code, f) => {
    expect(f.code).toMatch(/^[A-Z0-9_]{2,16}$/);
    expect(f.name.length).toBeGreaterThan(0);
    expect(f.name.length).toBeLessThanOrEqual(120);
    expect(f.name).toBe(f.name.trim());
    expect(f.name).toMatch(/^[\p{L}\p{N} ,.'&()-]+$/u);
  });

  it.each(seed.filter((f) => f.kind !== 'service').map((f) => [f.code, f] as const))(
    '%s sits at the first campus that hosts it (campuses.json)',
    (code, f) => {
      expect(f.campus, code).not.toBeNull();
      expect(source.campuses.map((c) => c.code)).toContain(f.campus);
      const campus = source.campuses.find((c) => c.code === f.campus);
      expect(upper(hostedCodes(campus?.faculties_hosted ?? ''))).toContain(code);
      expect(f.campus).toBe(
        source.campuses.find((c) => upper(hostedCodes(c.faculties_hosted)).includes(code))?.code,
      );
    },
  );

  it('holds every teaching unit campuses.json lists, so nobody has to choose a wrong one', () => {
    const listed = source.campuses.flatMap((c) => hostedCodes(c.faculties_hosted));
    const codes = new Set(seed.map((f) => f.code));
    // SHS is the doctoral school and CINIA a centre, not teaching units; USJ is the sports centre's name.
    const units = listed.filter((code) => !['SHS', 'CINIA', 'USJ'].includes(code));
    expect(units.filter((code) => !codes.has(code.toUpperCase()))).toEqual([]);
  });

  it('names INCI as the catalogue does (campuses.md: télécommunications et informatique)', () => {
    expect(seed.find((f) => f.code === 'INCI')?.name).toBe(
      'National Institute of Telecommunications and Computer Science',
    );
  });

  it('a PSG service names no campus', () => {
    const services = seed.filter((f) => f.kind === 'service');
    expect(services.map((f) => f.code)).toEqual(['STI', 'FACILITIES']);
    for (const f of services) expect(f.campus, f.code).toBeNull();
  });

  it('every campus with a faculty of its own has one in the seed', () => {
    const own = ['CSM', 'CFDSS', 'CST', 'CSH', 'CIS', 'CZB-TAA'];
    for (const campus of own) {
      expect(
        seed.some((f) => f.campus === campus),
        campus,
      ).toBe(true);
    }
  });
});
