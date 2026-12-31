// Demo script §8.2 (4): Karim owns the grey Kia Picanto, so that the price and car scenes need no setup by hand.
import { describe, expect, it } from 'vitest';
import { carsSql } from './seed-cars.ts';
import { demoPlan, demoSql } from './seed.ts';

const NOW = new Date('2026-12-28T06:00:00Z');
const plan = demoPlan(NOW);
const karim = plan.members.find((m) => m.username === 'karim.haddad')?.sub ?? '';

describe('the demo driver’s car', () => {
  it('gives Karim, and nobody else, one default grey Picanto with a sentinel plate', () => {
    const sql = carsSql(plan);
    expect(sql.match(/insert into public\.vehicles/g)).toHaveLength(1);
    expect(sql).toContain(`'${karim}'`);
    expect(sql).toContain("m.slug = 'ademe-kia-picanto-ice-1.2-at-2026'");
    expect(sql).toContain("2021, 'grey', 'X123', true");
  });

  it('fails the reset when the car list has no such model', () => {
    expect(carsSql(plan)).toContain('raise exception');
  });

  it('is part of the demo seed, the same bytes each time', () => {
    expect(demoSql(NOW)).toContain(carsSql(plan));
    expect(carsSql(demoPlan(NOW))).toBe(carsSql(plan));
  });
});
