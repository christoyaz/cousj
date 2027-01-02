// The attack-test register (security/pt-coverage.yaml; design 08 §25.4): a row cannot claim a test that is not
// there, and a row with no full proof says why. The catalogue's families must all have their rows.
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { exists, read, walk } from './lib/repo.ts';

interface Row {
  id: string;
  area: string;
  status: string;
  proof?: string[];
  note?: string;
}

const register = parse(read('security/pt-coverage.yaml')) as { version: number; rows: Row[] };
const STATUSES = ['proven', 'partial', 'not_local', 'not_built'];
const HAS_PROOF = ['proven', 'partial'];
/** Family and how many ids the catalogue gives it (08 §25.4). */
const FAMILIES = {
  AUTH: 4,
  SESS: 5,
  BOLA: 8,
  BOPLA: 5,
  BFLA: 3,
  RT: 3,
  VIS: 7,
  LIVE: 6,
  RATE: 6,
  INJ: 4,
  XSS: 3,
  ARR: 3,
  PRIV: 5,
  LOG: 1,
  DL: 1,
  ERR: 1,
  MOB: 6,
  BIZ: 6,
  MOD: 4,
  PEN: 3,
  AUTHZ: 1,
  EF: 1,
  STO: 3,
};

describe('security/pt-coverage.yaml', () => {
  it('has each id once, with a known status and an area', () => {
    const ids = register.rows.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const row of register.rows) {
      expect(row.id).toMatch(/^PT-[A-Z]+-\d{2}$/);
      expect(STATUSES, row.id).toContain(row.status);
      expect(row.area, row.id).toBeTruthy();
    }
  });

  it('names only files that exist, and names one wherever it claims a proof', () => {
    for (const row of register.rows) {
      if (HAS_PROOF.includes(row.status)) expect(row.proof?.length ?? 0, row.id).toBeGreaterThan(0);
      for (const path of row.proof ?? []) expect(exists(path), `${row.id}: ${path}`).toBe(true);
    }
  });

  it('cites test files only, and a test written for the list names its id', () => {
    for (const row of register.rows) {
      for (const path of row.proof ?? []) {
        expect(path, row.id).toMatch(/\.test\.(sql|ts)$/);
        if (path.startsWith('tools/pentest/') || path.startsWith('supabase/tests/security/'))
          expect(read(path), `${row.id}: ${path}`).toContain(row.id);
      }
    }
  });

  it('says why wherever the proof is not complete', () => {
    for (const row of register.rows) {
      if (row.status !== 'proven') expect(row.note, row.id).toBeTruthy();
    }
  });

  it.each(Object.entries(FAMILIES))('lists every PT-%s id', (family, count) => {
    const expected = Array.from({ length: count }, (_, i) => `PT-${family}-0${String(i + 1)}`);
    const listed = register.rows
      .map((row) => row.id)
      .filter((id) => id.startsWith(`PT-${family}-`));
    expect(listed).toEqual(expected);
  });
});

describe('the attack folder', () => {
  // `pnpm int:test pentest` would pick such a file up by its path, and pnpm security:all then refuses to run.
  it('holds no test that is not a live *.int.test.ts', () => {
    const stray = walk('tools/pentest').filter(
      (path) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(path) && !path.endsWith('.int.test.ts'),
    );
    expect(stray).toEqual([]);
  });
});

describe('the proofs that live outside the attack folder', () => {
  // pnpm security:all runs them from its own lists, and refuses to run the attack steps when one is missing there.
  it('are each in a list of tools/security/all.ts', () => {
    const runner = read('tools/security/all.ts');
    const unlisted = register.rows
      .flatMap((row) => row.proof ?? [])
      .filter((path) => path.endsWith('.int.test.ts') && !path.startsWith('tools/pentest/'))
      .filter((path) => !runner.includes(`'${path}'`));
    expect(unlisted).toEqual([]);
  });
});
