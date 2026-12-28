// B94 (review-log X7-5): the town and village names the place-name search reads. Public map names only; the file's
// header says where they were taken from and under which licence.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { demoSql, localities, localitiesSql, placesSql, type Point } from './seed.ts';

const file = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../supabase/seed/localities.json'), 'utf8'),
) as { source: { licence: string; attribution: string }; localities: unknown[] };
const DISTRICTS = [
  'Beirut',
  'Metn',
  'Kesrouan',
  'Baabda',
  'Koura',
  'Tripoli',
  'Saida',
  'Zahle',
  'Other',
];

describe('the localities', () => {
  it('carry their licence and attribution', () => {
    expect(file.source.licence).toBe('ODbL-1.0');
    expect(file.source.attribution).toContain('OpenStreetMap contributors');
  });

  it('are named in NOTICE, under their own licence', () => {
    const notice = readFileSync(join(import.meta.dirname, '../../NOTICE'), 'utf8');
    const start = notice.indexOf('supabase/seed/localities.json');
    expect(start).toBeGreaterThan(-1);
    const entry = notice.slice(notice.lastIndexOf('\n- ', start), notice.indexOf('\n- ', start));
    expect(entry).toContain('OpenStreetMap contributors');
    expect(entry).toContain('Overture Maps Foundation');
    expect(entry).toContain('ODbL');
    expect(entry).toContain('not the Apache License');
  });

  it('answer the usual names of the main towns', () => {
    const at = (name: string) => localities().filter((l) => l.name === name);
    for (const name of ['Saida', 'Sidon', 'Tripoli', 'Jbeil', 'Byblos', 'Naccache', 'Hamra'])
      expect(at(name).length, name).toBeGreaterThan(0);
    expect(at('Beirut')[0]?.point).toEqual([35.5069, 33.8954]);
  });

  it('are clean names in Lebanon, each with one of the nine districts and an area', () => {
    const all = localities();
    expect(all.length).toBe(file.localities.length);
    expect(all.length).toBeGreaterThan(1500);
    for (const l of all) {
      expect(l.name.length, l.name).toBeGreaterThanOrEqual(2);
      expect(l.name.length, l.name).toBeLessThanOrEqual(120);
      expect(l.name, l.name).not.toMatch(/\p{C}|^\s|\s$|\s\s/u);
      expect(DISTRICTS, l.name).toContain(l.district);
      expect(l.area.length, l.name).toBeGreaterThanOrEqual(2);
      expect(l.point[0], l.name).toBeGreaterThanOrEqual(35.1);
      expect(l.point[0], l.name).toBeLessThanOrEqual(36.63);
      expect(l.point[1], l.name).toBeGreaterThanOrEqual(33.05);
      expect(l.point[1], l.name).toBeLessThanOrEqual(34.7);
    }
    expect(new Set(all.map((l) => l.id)).size).toBe(all.length);
  });

  it('know well-known towns in the right district', () => {
    const district = (name: string) => localities().find((l) => l.name === name)?.district;
    expect(['Jounieh', 'Jal El Dib', 'Achrafieh', 'Hazmieh', 'Zahle'].map(district)).toEqual([
      'Kesrouan',
      'Metn',
      'Beirut',
      'Baabda',
      'Zahle',
    ]);
  });

  it('answer Tyre and Tripoli by their local names too (B94)', () => {
    const point = (name: string) => localities().find((l) => l.name === name)?.point;
    expect(point('Sour')).toEqual(point('Tyre'));
    expect(point('Trablous')).toEqual(point('Tripoli'));
  });

  it('hold no town twice under two spellings of one name (B94)', () => {
    const key = (name: string) =>
      name
        .toLowerCase()
        .replace(/[-'’ ]+/gu, ' ')
        .replace(/\b(el|al) /gu, '')
        .replace(/(.)\1+/gu, '$1');
    const seen = new Map<string, Point[]>();
    // "El Hamra" is kept beside "Hamra" on purpose: the search matches the typed words as they are.
    for (const l of localities().filter((t) => t.name !== 'El Hamra')) {
      const near = (seen.get(key(l.name)) ?? []).filter(
        (p) => Math.hypot((p[0] - l.point[0]) * 92.5, (p[1] - l.point[1]) * 111) < 3,
      );
      expect(near, l.name).toHaveLength(0);
      seen.set(key(l.name), [...(seen.get(key(l.name)) ?? []), l.point]);
    }
  });

  it('are loaded into the search’s own table, never into places, after the common spots', () => {
    const sql = localitiesSql();
    expect(sql).toContain('insert into private.place_names');
    expect(sql).not.toMatch(/\b(insert into|update|delete from) public\.places\b/u);
    // A name a place names nearby is left to the place, so the search offers it once.
    expect(sql).toContain('extensions.st_dwithin(p.location, v.location, 3000)');
    // Only a place the search can show takes a town's room.
    expect(sql).toContain("p.active and p.kind <> 'campus_gate'");
    // A newer file replaces the older rows: a changed one is rewritten and one that is gone is removed.
    expect(sql).toContain('delete from private.place_names');
    expect(sql).not.toMatch(/\btruncate\b/iu);
    const all = demoSql(new Date('2026-12-15T08:00:00.000Z'));
    expect(all.indexOf(sql)).toBeGreaterThan(all.indexOf(placesSql()));
  });
});
