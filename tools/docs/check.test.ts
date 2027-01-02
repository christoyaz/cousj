import { describe, expect, it } from 'vitest';
import {
  checkFeatures,
  checkFsCoverage,
  countTodos,
  generatedFiles,
  orphanCards,
  noteFindings,
  sharedLogFindings,
} from './check.ts';
import { generateInventory } from './inventory.ts';
import { generateNotifications } from './notifications.ts';
import { generateRlsMatrix } from './rls.ts';
import { generateRpcCatalogue } from './rpc.ts';

const f = (id: string, rcm: string[]): Record<string, unknown> => ({
  id,
  slug: id.toLowerCase(),
  rcm,
});

describe('checkFsCoverage (design 09 §9.4)', () => {
  const rcmIds = new Set(['F-01', 'ADD-DOC-FEAT']);
  const has = (path: string): boolean => path !== 'docs/fs/FS-02-fs-02.md';

  it('accepts features with a card and known rows', () => {
    expect(checkFsCoverage([f('FS-01', ['F-01'])], rcmIds, has)).toEqual([]);
  });

  it('refuses a feature without its card, without a row, or naming an unknown row', () => {
    expect(checkFsCoverage([f('FS-02', ['F-01'])], rcmIds, has)).toHaveLength(1);
    expect(checkFsCoverage([f('FS-01', [])], rcmIds, has)).toHaveLength(1);
    expect(checkFsCoverage([f('FS-01', ['F-99'])], rcmIds, has)).toHaveLength(1);
  });

  it('refuses duplicate feature ids', () => {
    expect(checkFsCoverage([f('FS-01', ['F-01']), f('FS-01', ['F-01'])], rcmIds, has)).toHaveLength(
      1,
    );
  });
});

describe('orphanCards', () => {
  it('refuses an FS card that no docs/features.yaml entry generates', () => {
    const generated = new Set(['docs/fs/FS-01-sign-in.md']);
    const paths = ['docs/fs/FS-01-sign-in.md', 'docs/fs/FS-02-old-name.md', 'docs/fs/_template.md'];
    expect(orphanCards(paths, generated)).toEqual([
      'docs/fs/FS-02-old-name.md: no docs/features.yaml entry generates this card (rename or delete it)',
    ]);
  });
});

describe('countTodos', () => {
  it('counts the TODO(docs) stub markers', () => {
    expect(countTodos('a TODO(docs): x\nTODO(docs): y\nTODO: not counted')).toBe(2);
  });
});

describe('checkFeatures', () => {
  const good = {
    id: 'FS-01',
    slug: 'sign-in',
    title: 'Sign-in',
    group: 'members-core',
    actors: ['member'],
    steps: ['B07'],
    screens: [],
    console: [],
    settings: [],
    notifications: [],
    flows: [],
    rcm: ['F-01'],
    status: 'designed',
    tables: [],
    rpcs: [],
  };

  it('refuses a feature without its tables and rpcs lists (B105)', () => {
    const feature: Record<string, unknown> = { ...good };
    delete feature['tables'];
    delete feature['rpcs'];
    expect(checkFeatures({ version: 1, features: [feature] })).toEqual([
      'FS-01: tables must be a list of strings',
      'FS-01: rpcs must be a list of strings',
    ]);
  });

  it('accepts a well-formed file', () => {
    expect(checkFeatures({ version: 1, features: [good] })).toEqual([]);
  });

  it("accepts the card template's statuses for a shipped feature and a switched-off one", () => {
    for (const feature of [
      { ...good, status: 'shipped' },
      { ...good, group: 'extras', status: 'designed, behind a flag, not enabled' },
    ])
      expect(checkFeatures({ version: 1, features: [feature] })).toEqual([]);
  });

  it('refuses the switched-off status on a card that is not an extra', () => {
    const status = 'designed, behind a flag, not enabled';
    expect(checkFeatures({ version: 1, features: [{ ...good, status }] })).toEqual([
      `FS-01: status '${status}' is for the extras only`,
    ]);
  });

  it('refuses a missing field, a malformed id or slug, an unknown group or status', () => {
    expect(checkFeatures({ version: 1, features: [{ ...good, slug: undefined }] })).toEqual([
      'FS-01: slug must be kebab-case',
    ]);
    expect(
      checkFeatures({
        version: 1,
        features: [{ ...good, id: 'F-1', group: 'core', status: 'shiped', screens: 'M01' }],
      }),
    ).toEqual([
      'F-1: id must be FS-nn',
      'F-1: group must be members-core, console-core or extras',
      'F-1: screens must be a list of strings',
      "F-1: status must be designed, shipped or 'designed, behind a flag, not enabled'",
    ]);
  });

  it('refuses another version or a missing list', () => {
    expect(checkFeatures({ version: 2, features: [] })).toEqual([
      'docs/features.yaml: version must be 1',
    ]);
    expect(checkFeatures({ version: 1 })).toEqual(['docs/features.yaml: features must be a list']);
  });
});

describe('checkFeatures and checkFsCoverage, more malformed input (B02c coverage)', () => {
  it('reports an empty file and an empty entry', () => {
    expect(checkFeatures(null)).toEqual([
      'docs/features.yaml: version must be 1',
      'docs/features.yaml: features must be a list',
    ]);
    expect(checkFeatures({ version: 1, features: [null] })).toEqual(
      expect.arrayContaining(['(no id): id must be FS-nn', '(no id): title is missing']),
    );
  });

  it('reports a feature that names no rcm row', () => {
    const findings = checkFsCoverage([{ id: 'FS-01', slug: 'a' }], new Set(), () => true);
    expect(findings).toEqual(['FS-01: names no rcm.yaml row']);
  });
});

describe('sharedLogFindings (the shared logs only grow; #247, #258)', () => {
  it("passes on the shared-logs check's violations", () => {
    expect(
      sharedLogFindings(() => ({ base: 'a', merges: 0, violations: ['x: drops a row'] })),
    ).toEqual(['x: drops a row']);
  });

  it('turns a base that cannot be read into a finding, so docs:check fails closed', () => {
    expect(
      sharedLogFindings(() => {
        throw new Error('shared-logs: cannot read the base refs/remotes/origin/main');
      }),
    ).toEqual(['shared-logs: cannot read the base refs/remotes/origin/main']);
  });
});

describe('noteFindings (no shared log written by hand; docs/notes/README.md)', () => {
  it("passes on the notes check's findings, and turns an unreadable base into one", () => {
    expect(noteFindings(() => ['CHANGELOG.md: a row written by hand'])).toEqual([
      'CHANGELOG.md: a row written by hand',
    ]);
    expect(
      noteFindings(() => {
        throw new Error('notes: cannot read the base refs/remotes/origin/main');
      }),
    ).toEqual(['notes: cannot read the base refs/remotes/origin/main']);
  });
});

describe('generated catalogues (09 §9.3)', () => {
  it('docs:check compares the RPC catalogue and the data inventory too', () => {
    const files = generatedFiles([]);
    expect(files.get('docs/generated/rpc-catalogue.md')).toBe(generateRpcCatalogue());
    expect(files.get('docs/generated/rls-matrix.md')).toBe(generateRlsMatrix());
    expect(files.get('docs/generated/data-inventory.md')).toBe(generateInventory());
    expect(files.get('docs/generated/notifications.md')).toBe(generateNotifications());
  });
});
