// The public places of 02 §14.4 reach every deployed host through migrations, as the campuses do: the demo seed is
// loaded only on local, CI and staging. Every place the seed knows is a row of a reference migration, with the same
// id, name, kind, point, locality and district, so a place added or moved in the seed needs a new migration.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  demoPlaces,
  placesSql,
  pointNamed,
  seededPoint,
  keptPlacesSql,
  demoSql,
} from '../seed/seed.ts';
import { read, repoRoot } from './lib/repo.ts';

const folder = 'supabase/migrations';
const files = readdirSync(join(repoRoot, folder))
  .filter((f) => f.endsWith('_reference_places.sql'))
  .map((f) => read(`${folder}/${f}`));
const migrations = files.join('\n');

const rows = placesSql()
  .split('\n')
  .filter((line) => line.startsWith('  ('))
  .map((line) => line.replace(/,$/u, ''));

describe('the reference places migration', () => {
  it('has one row in the seed for every place', () => {
    expect(rows).toHaveLength(demoPlaces().length);
  });

  it('holds every place of the seed, byte for byte', () => {
    expect(rows.filter((row) => !migrations.includes(row))).toEqual([]);
  });

  it('never overwrites a place a host already has, and writes places only', () => {
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(file).toContain('where not exists');
      expect(file).toContain('on conflict (id) do nothing;');
      const sql = file.replace(/--.*$/gmu, '');
      expect(sql).not.toMatch(/\b(?:update|delete|truncate|drop|alter)\b/iu);
      expect(new Set(sql.match(/insert into \S+/gu))).toEqual(
        new Set(['insert into public.places']),
      );
    }
  });

  // The demo's own town points are approximate (demo.json); where one is over 1 km from the OpenStreetMap place
  // node of its name, a real server gets the node's point.
  it.each([
    ['Zouk Mosbeh', 35.6152, 33.9559],
    ['Jdeideh', 35.5704, 33.8922],
    ['Mansourieh', 35.5665, 33.8575],
    ['Beit Mery', 35.6033, 33.8663],
  ])('puts %s on its OpenStreetMap place node', (name, lon, lat) => {
    expect(rows.find((row) => row.includes(`'${name}'`))).toContain(
      `POINT(${String(lon)} ${String(lat)})`,
    );
  });
});

// A host seeded before 20261225351500 (staging) holds four towns at the demo's earlier, approximate points, and the
// reference migration leaves a place it already has. A later migration moves them, and only those still there: a
// point an administrator has edited since is left.
describe('the town points migration', () => {
  const file = readdirSync(join(repoRoot, folder)).find((f) => f.endsWith('_b15_town_points.sql'));
  const sql = file === undefined ? '' : read(`${folder}/${file}`).replace(/--.*$/gmu, '');

  it.each([
    ['c0c68c99-6954-4f9e-827b-da07875620a3', 'Jdeideh', '35.56 33.88', '35.5704 33.8922'],
    ['f8e3fc0c-a200-4c1f-8298-748ba93603bb', 'Mansourieh', '35.578 33.862', '35.5665 33.8575'],
    ['8cd32e5b-e3a0-456b-862d-3ffce569b1f8', 'Beit Mery', '35.598 33.857', '35.6033 33.8663'],
  ])(
    'moves %s (%s) from its earlier point to the one the table now takes',
    (id, name, was, now) => {
      expect(sql).toContain(
        `('${id}'::uuid, 'SRID=4326;POINT(${was})'::extensions.geography, 'SRID=4326;POINT(${now})'::extensions.geography)`,
      );
      expect(rows.find((row) => row.includes(`'${name}'`))).toContain(`('${id}'::uuid`);
      expect(rows.find((row) => row.includes(`'${name}'`))).toContain(`POINT(${now})`);
    },
  );

  // A seeded request on T1 is picked up there: at the node, 1.4 km off the motorway, the live quote would break the
  // driver's promise (demo script §8.2 (9)), so a seeded host keeps the point its trips were built on.
  it('leaves Zouk Mosbeh on a seeded host, and keeps its demo point', () => {
    expect(sql).not.toContain('e542c6b7-5100-46a7-840a-610bb872f36b');
    expect(pointNamed('Zouk Mosbeh')).toEqual([35.6125, 33.968]);
  });

  it('writes the location of a place still at its earlier point, and nothing else', () => {
    expect(sql).toContain('set location = v.new_location');
    expect(sql).toMatch(
      /where p\.id = v\.id\s+and extensions\.st_dwithin\(p\.location, v\.old_location, 1\)/u,
    );
    expect(sql.match(/\b(?:update|insert into|delete|truncate|drop|alter)\b/giu)).toEqual([
      'update',
    ]);
  });
});

// The app names a pin by the locality of the nearest place (svc.pin_context), so after a load of the demo data each
// town's own demo point must still read as that town (the demo script names Zouk Mosbeh).
describe('the names of the demo pins', () => {
  const metres = (a: [number, number], b: [number, number]): number => {
    const rad = Math.PI / 180;
    const x = (b[0] - a[0]) * rad * Math.cos(((a[1] + b[1]) / 2) * rad);
    return Math.hypot(x, (b[1] - a[1]) * rad) * 6_371_000;
  };
  const places = demoPlaces().map((p) => ({ ...p, at: seededPoint(p) }));
  const own = demoPlaces().filter((p) => {
    try {
      pointNamed(p.name);
      return true;
    } catch {
      return false;
    }
  });

  it('covers the towns of the demo', () => {
    expect(own.map((p) => p.name)).toEqual(expect.arrayContaining(['Zouk Mosbeh', 'Mansourieh']));
  });

  it.each(own.map((p) => [p.name, p.locality] as const))('reads %s as %s', (name, locality) => {
    const pin = pointNamed(name);
    const nearest = places
      .map((p) => ({ locality: p.locality, d: metres(pin, p.at) }))
      .sort((a, b) => a.d - b.d)[0];
    expect(nearest?.locality).toBe(locality);
  });

  it('puts a moved town back where its seeded trips expect it', () => {
    expect(keptPlacesSql()).toBe(
      '-- A kept town moves back from its node (demo-places.json).\n' +
        "update public.places set location = 'SRID=4326;POINT(35.6125 33.968)'::geography\n" +
        "where id = 'e542c6b7-5100-46a7-840a-610bb872f36b'::uuid and extensions.st_dwithin(location, 'SRID=4326;POINT(35.6152 33.9559)'::geography, 1);\n",
    );
  });

  it('runs that statement in a load of the demo data, after the places', () => {
    const load = demoSql(new Date('2026-12-30T08:00:00Z'));
    expect(load).toContain(keptPlacesSql());
    expect(load.indexOf(keptPlacesSql())).toBeGreaterThan(load.indexOf(placesSql()));
  });
});
