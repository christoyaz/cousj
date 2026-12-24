import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { read } from './lib/repo.ts';
import {
  checkExceptions,
  checkLicences,
  licenceAllowed,
  osiIds,
  packagesFromPnpm,
  readWorkspaces,
  shippedPackages,
  type Exception,
  type Workspace,
} from './licences.ts';
import { SHA256, SOURCE } from './osi-list.ts';

const osi = new Set([
  'MIT',
  'Apache-2.0',
  'ISC',
  'OFL-1.1',
  'GPL-2.0',
  'GPL-3.0-only',
  'LGPL-2.1-or-later',
  'AGPL-3.0-only',
]);
const pkg = (
  name: string,
  license: string,
): { name: string; versions: string[]; license: string } => ({
  name,
  versions: ['1.0.0'],
  license,
});

describe('licenceAllowed (design 09 A3)', () => {
  it.each([
    'MIT',
    'Apache-2.0',
    '(MIT OR Apache-2.0)',
    'MIT AND ISC',
    'ODbL-1.0',
    'CC-BY-4.0',
    'CC0-1.0',
    'OFL-1.1',
  ])(
    'allows %s, an OSI-approved licence or one of the four data, style and font licences',
    (licence) => {
      expect(licenceAllowed(licence, osi, false)).toBe(true);
    },
  );

  it.each([
    'CC-BY-3.0',
    'WTFPL',
    'FSL-1.1-MIT',
    'UNKNOWN',
    'UNLICENSED',
    'SEE LICENSE IN LICENSE.md',
    'MIT AND WTFPL',
    '(MIT',
    '',
  ])('refuses %s', (licence) => {
    expect(licenceAllowed(licence, osi, false)).toBe(false);
  });

  // Review round 1 (Codex): a WITH rider can restrict as well as grant (Commons Clause), so a WITH
  // expression is refused unless security/licence-exceptions.yaml names it; it was allowed before.
  it('reads the operators in any case and a deprecated "+" id, and refuses any WITH rider', () => {
    expect(licenceAllowed('mit or WTFPL', osi, false)).toBe(true);
    expect(licenceAllowed('GPL-3.0-only WITH Classpath-exception-2.0', osi, false)).toBe(false);
    expect(licenceAllowed('MIT WITH LicenseRef-Restricted', osi, false)).toBe(false);
    expect(licenceAllowed('GPL-2.0+', osi, false)).toBe(true);
  });

  it.each(['OR MIT', 'MIT)', 'MIT WITH', 'MIT WITH AND', 'MIT WITH (', '()', 'MIT OR'])(
    'refuses the malformed expression %s',
    (licence) => {
      expect(licenceAllowed(licence, osi, false)).toBe(false);
    },
  );

  it('keeps GPL, AGPL and LGPL out of the app and console bundles', () => {
    for (const licence of ['GPL-3.0-only', 'AGPL-3.0-only', 'LGPL-2.1-or-later', 'GPL-2.0+']) {
      expect(licenceAllowed(licence, osi, false), `${licence} in a tool`).toBe(true);
      expect(licenceAllowed(licence, osi, true), `${licence} in a bundle`).toBe(false);
    }
    expect(licenceAllowed('(GPL-3.0-only OR MIT)', osi, true)).toBe(true);
    expect(licenceAllowed('GPL-3.0-only AND MIT', osi, true)).toBe(false);
  });
});

describe('checkLicences', () => {
  const exceptions: Exception[] = [
    {
      package: '@sentry/cli',
      licence: 'FSL-1.1-MIT',
      why: 'w',
      where: 'build time',
      review: '2027-04-18',
    },
  ];

  it('passes allowed licences and an exception that matches the package and the licence', () => {
    const result = checkLicences(
      [pkg('a', 'MIT'), pkg('@sentry/cli', 'FSL-1.1-MIT'), pkg('tiles', 'ODbL-1.0')],
      new Set(),
      osi,
      exceptions,
    );
    expect(result.findings).toEqual([]);
    expect(result.review).toEqual(['tiles@1.0.0 ODbL-1.0']);
    expect(result.excepted).toEqual(['@sentry/cli@1.0.0 FSL-1.1-MIT']);
  });

  it('refuses a licence off the list, and an exception for another licence', () => {
    const result = checkLicences(
      [pkg('spdx-exceptions', 'CC-BY-3.0'), pkg('@sentry/cli', 'BUSL-1.1')],
      new Set(),
      osi,
      exceptions,
    );
    expect(result.findings).toEqual([
      'spdx-exceptions@1.0.0: CC-BY-3.0 is not on the allow-list (design 09 A3); add an exception to security/licence-exceptions.yaml only with the student',
      '@sentry/cli@1.0.0: BUSL-1.1 is not on the allow-list (design 09 A3); add an exception to security/licence-exceptions.yaml only with the student',
    ]);
  });

  it('refuses a GPL-family package that the app or the console ships, and allows it in a tool', () => {
    const packages = [pkg('copyleft', 'GPL-3.0-only')];
    expect(checkLicences(packages, new Set(), osi, []).findings).toEqual([]);
    expect(checkLicences(packages, new Set(['copyleft']), osi, []).findings).toEqual([
      'copyleft@1.0.0: GPL-3.0-only is copyleft and ships in the app or the console (design 09 A3)',
    ]);
  });
});

describe('checkExceptions', () => {
  const entry = { package: 'p', licence: 'L', why: 'w', where: 'build time', review: '2027-04-18' };

  it('accepts a complete entry whose review date has not passed', () => {
    expect(checkExceptions({ exceptions: [entry] }, '2027-04-18')).toEqual([]);
  });

  it('refuses a missing field, a malformed date and a review date that has passed', () => {
    expect(checkExceptions({ exceptions: [{ ...entry, why: '' }] }, '2026-10-18')).toEqual([
      'licence exception 1 (p): why is missing',
    ]);
    expect(checkExceptions({ exceptions: [{ ...entry, review: 'soon' }] }, '2026-10-18')).toEqual([
      'licence exception 1 (p): review must be a date, YYYY-MM-DD',
    ]);
    expect(checkExceptions({ exceptions: [entry] }, '2027-04-19')).toEqual([
      'licence exception 1 (p): the review date 2027-04-18 has passed; review it with the student',
    ]);
    expect(checkExceptions({}, '2026-10-18')).toEqual([
      'security/licence-exceptions.yaml: exceptions must be a list',
    ]);
  });

  it('holds the two first entries, @sentry/cli and the Semgrep image (S0-152)', () => {
    const doc = parse(read('security/licence-exceptions.yaml')) as { exceptions: Exception[] };
    expect(checkExceptions(doc, '2026-10-18')).toEqual([]);
    // The first two entries; B03a added splinter after them.
    expect(doc.exceptions.slice(0, 2).map((exception) => exception.package)).toEqual([
      '@sentry/cli',
      'docker.io/semgrep/semgrep',
    ]);
  });
});

describe('the OSI list (S0-152: the approved SPDX ids only, from a pinned source)', () => {
  it('keeps the OSI-approved ids of an SPDX licence list, deprecated ones included, sorted', () => {
    const spdx = {
      licenses: [
        { licenseId: 'MIT', isOsiApproved: true },
        { licenseId: 'CC-BY-4.0', isOsiApproved: false },
        { licenseId: 'GPL-2.0', isOsiApproved: true, isDeprecatedLicenseId: true },
        { licenseId: 'Apache-2.0', isOsiApproved: true },
      ],
    };
    expect(osiIds(spdx)).toEqual(['Apache-2.0', 'GPL-2.0', 'MIT']);
    expect(() => osiIds({})).toThrow('not an SPDX licence list');
  });

  it('is generated from a tagged SPDX release with its SHA-256', () => {
    const doc = JSON.parse(read('security/osi-licences.json')) as {
      source: string;
      sha256: string;
      ids: string[];
    };
    expect(doc.source).toMatch(
      /^https:\/\/raw\.githubusercontent\.com\/spdx\/license-list-data\/v\d+\.\d+(?:\.\d+)?\/json\/licenses\.json$/,
    );
    expect(doc.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(doc.ids).toEqual([...new Set(doc.ids)].sort());
    expect(doc.ids).toEqual(expect.arrayContaining(['MIT', 'Apache-2.0', 'BSD-3-Clause', 'ISC']));
    expect(doc.ids).not.toContain('CC-BY-4.0');
  });

  it('matches the source and the SHA-256 pinned in tools/checks/osi-list.ts', () => {
    const doc = JSON.parse(read('security/osi-licences.json')) as {
      source: string;
      sha256: string;
    };
    expect([doc.source, doc.sha256]).toEqual([SOURCE, SHA256]);
  });
});

describe('packagesFromPnpm', () => {
  it('flattens the licence groups of `pnpm licenses list --json`', () => {
    const json = JSON.stringify({
      MIT: [{ name: 'a', versions: ['1.0.0', '2.0.0'], license: 'MIT', paths: [] }],
      'CC-BY-3.0': [{ name: 'b', versions: ['3.0.0'], license: 'CC-BY-3.0', paths: [] }],
    });
    expect(packagesFromPnpm(json)).toEqual([
      { name: 'a', versions: ['1.0.0', '2.0.0'], license: 'MIT' },
      { name: 'b', versions: ['3.0.0'], license: 'CC-BY-3.0' },
    ]);
  });

  it("reads pnpm's plain-text answer for a workspace with no production dependency as none", () => {
    expect(packagesFromPnpm('No licenses in packages found\n')).toEqual([]);
  });

  it('refuses anything else, so a failed listing never passes as empty', () => {
    expect(() => packagesFromPnpm('ERR_PNPM_MISSING_PACKAGE_INDEX_FILE')).toThrow();
  });

  it("refuses pnpm's JSON error object and a malformed package (B02c)", () => {
    expect(() =>
      packagesFromPnpm('{"error":{"code":"ERR_PNPM_MISSING_PACKAGE_INDEX_FILE","message":"m"}}'),
    ).toThrow('unexpected "error" entry');
    expect(() => packagesFromPnpm('{"MIT":[{"name":"a","license":"MIT"}]}')).toThrow(
      'malformed package in "MIT"',
    );
  });
});

describe('checkLicences, the review list (B02c)', () => {
  it('lists a data, style or font licence for review whatever its case', () => {
    const result = checkLicences([pkg('font', '(cc0-1.0 OR MIT)')], new Set(), osi, []);
    expect(result).toEqual({ findings: [], review: ['font@1.0.0 (cc0-1.0 OR MIT)'], excepted: [] });
  });
});

describe('malformed exception entries and SPDX lists (B02c coverage)', () => {
  it('reports an empty exception entry by its number', () => {
    expect(checkExceptions({ exceptions: [null] }, '2026-10-18')).toEqual(
      ['package', 'licence', 'why', 'where', 'review'].map(
        (field) => `licence exception 1 (?): ${field} is missing`,
      ),
    );
  });

  it('skips an SPDX entry whose id is not a string', () => {
    const spdx = {
      licenses: [
        { licenseId: 3, isOsiApproved: true },
        { licenseId: 'MIT', isOsiApproved: true },
      ],
    };
    expect(osiIds(spdx)).toEqual(['MIT']);
  });
});

describe('review round 1 (Codex): copyleft in a bundle and review dates', () => {
  const gpl = (licence: string): Exception => ({
    package: 'copyleft',
    licence,
    why: 'w',
    where: 'tools only',
    review: '2027-04-18',
  });

  it('refuses GPL-family code that ships, even with an exception entry', () => {
    for (const licence of ['GPL-3.0-only', 'GPL-3.0-only AND WTFPL']) {
      const result = checkLicences([pkg('copyleft', licence)], new Set(['copyleft']), osi, [
        gpl(licence),
      ]);
      expect(result.findings).toEqual([
        `copyleft@1.0.0: ${licence} is copyleft and ships in the app or the console (design 09 A3)`,
      ]);
    }
    const either = checkLicences(
      [pkg('copyleft', '(GPL-3.0-only OR MIT)')],
      new Set(['copyleft']),
      osi,
      [],
    );
    expect(either.findings).toEqual([]);
  });

  // Review round 2 (Codex): the copyleft analysis must not count a rider as copyleft.
  it('lets an exception entry choose a shipped non-copyleft alternative that has a rider', () => {
    const licence = 'GPL-3.0-only OR MIT WITH LicenseRef-Restricted';
    const result = checkLicences([pkg('copyleft', licence)], new Set(['copyleft']), osi, [
      { ...gpl(licence), where: 'apps/mobile' },
    ]);
    expect(result.findings).toEqual([]);
    expect(result.excepted).toEqual([`copyleft@1.0.0 ${licence}`]);
  });

  it('lets an exception entry cover a WITH rider outside the bundles', () => {
    const licence = 'GPL-3.0-only WITH Classpath-exception-2.0';
    const result = checkLicences([pkg('copyleft', licence)], new Set(), osi, [gpl(licence)]);
    expect(result).toEqual({ findings: [], review: [], excepted: [`copyleft@1.0.0 ${licence}`] });
  });

  it('refuses a review date that is not a real calendar date', () => {
    const entry = {
      package: 'p',
      licence: 'L',
      why: 'w',
      where: 'build time',
      review: '2027-99-99',
    };
    expect(checkExceptions({ exceptions: [entry] }, '2026-10-18')).toEqual([
      'licence exception 1 (p): review must be a date, YYYY-MM-DD',
    ]);
    expect(
      checkExceptions({ exceptions: [{ ...entry, review: '2027-02-30' }] }, '2026-10-18'),
    ).toEqual(['licence exception 1 (p): review must be a date, YYYY-MM-DD']);
  });
});

describe('shippedPackages: what a bundle ships through its workspace dependencies (B105)', () => {
  const workspaces: Workspace[] = [
    {
      dir: 'apps/mobile',
      name: '@x/mobile',
      dependencies: { '@x/api': 'workspace:*', react: '1.0.0' },
      devDependencies: { '@x/config': 'workspace:*' },
    },
    { dir: 'packages/api', name: '@x/api', dependencies: { '@x/schemas': 'workspace:^' } },
    // A cycle back to the first package must not loop.
    { dir: 'packages/schemas', name: '@x/schemas', dependencies: { '@x/api': 'workspace:*' } },
    { dir: 'packages/config', name: '@x/config' },
  ];
  const own: Record<string, string> = {
    'apps/mobile': 'react',
    'packages/api': 'supabase',
    'packages/schemas': 'zod',
    'packages/config': 'eslint',
  };
  const list = (dir: string): ReturnType<typeof pkg>[] => [pkg(own[dir] ?? '?', 'MIT')];

  it('includes their production dependencies transitively, and no development one', () => {
    expect(shippedPackages('apps/mobile', workspaces, list).map((found) => found.name)).toEqual([
      'react',
      'supabase',
      'zod',
    ]);
  });

  it('follows optional, peer and aliased workspace dependencies', () => {
    const app: Workspace = {
      dir: 'apps/mobile',
      name: '@x/mobile',
      optionalDependencies: { '@x/api': 'workspace:*' },
      peerDependencies: { alias: 'workspace:@x/config@*' },
    };
    const found = shippedPackages('apps/mobile', [app, ...workspaces.slice(1)], list);
    expect(found.map((entry) => entry.name).sort()).toEqual(['eslint', 'react', 'supabase', 'zod']);
  });

  it('refuses an app or a workspace dependency it cannot find', () => {
    expect(() => shippedPackages('apps/none', workspaces, list)).toThrow('apps/none');
    expect(() => shippedPackages('apps/mobile', workspaces.slice(0, 1), list)).toThrow('@x/api');
  });

  it.each(['link:../../packages/api', 'file:../../packages/api', 'workspace:../../packages/api'])(
    'follows a workspace named by its path, %s',
    (spec) => {
      const app: Workspace = { dir: 'apps/mobile', name: '@x/mobile', dependencies: { ui: spec } };
      const found = shippedPackages('apps/mobile', [app, ...workspaces.slice(1)], list);
      expect(found.map((entry) => entry.name).sort()).toEqual(['react', 'supabase', 'zod']);
    },
  );

  it.each(['link:../../elsewhere', 'file:../vendor/thing.tgz', 'workspace:../../elsewhere'])(
    'refuses a path that is no workspace, %s',
    (spec) => {
      const app: Workspace = { dir: 'apps/mobile', name: '@x/mobile', dependencies: { ui: spec } };
      expect(() => shippedPackages('apps/mobile', [app], list)).toThrow('ui');
    },
  );

  // pnpm also links a workspace from a bare path, an override or a catalog entry: the lockfile says so.
  it.each(['../../packages/api', '1.0.0', 'catalog:'])(
    'follows the workspace the lockfile links, whatever the manifest says (%s)',
    (spec) => {
      const app: Workspace = {
        dir: 'apps/mobile',
        name: '@x/mobile',
        dependencies: { ui: spec },
        locked: { ui: 'link:../../packages/api' },
      };
      const found = shippedPackages('apps/mobile', [app, ...workspaces.slice(1)], list);
      expect(found.map((entry) => entry.name).sort()).toEqual(['react', 'supabase', 'zod']);
    },
  );

  it('refuses a locked link to a folder that is no workspace', () => {
    const app: Workspace = {
      dir: 'apps/mobile',
      name: '@x/mobile',
      dependencies: { ui: '1.0.0' },
      locked: { ui: 'link:../../elsewhere' },
    };
    expect(() => shippedPackages('apps/mobile', [app], list)).toThrow('ui');
  });

  it("reads this repository's locked links", () => {
    const console_ = readWorkspaces().find((workspace) => workspace.dir === 'apps/console');
    expect(console_?.locked?.['@cousj/api-client']).toBe('link:../../packages/api-client');
  });

  // An "npm:" alias shares a name without being the same package.
  it('does not let an alias of the same name excuse a hidden peer', () => {
    const api: Workspace = {
      dir: 'packages/api',
      name: '@x/api',
      peerDependencies: { driver: '1.0.0' },
      devDependencies: { driver: '1.0.0' },
    };
    const app: Workspace = {
      dir: 'apps/mobile',
      name: '@x/mobile',
      dependencies: { '@x/api': 'workspace:*', driver: 'npm:other@1.0.0' },
    };
    expect(() => shippedPackages('apps/mobile', [app, api], list)).toThrow('driver');
  });

  // pnpm records such a peer as a development dependency only, so `licenses list --prod` leaves it out.
  it('refuses a peer that is also a development dependency and that nothing ships by name', () => {
    const api: Workspace = {
      dir: 'packages/api',
      name: '@x/api',
      peerDependencies: { driver: '1.0.0' },
      devDependencies: { driver: '1.0.0' },
    };
    const app = workspaces[0] as Workspace;
    expect(() => shippedPackages('apps/mobile', [app, api], list)).toThrow('driver');
    const declared = { ...app, dependencies: { ...app.dependencies, driver: '1.0.0' } };
    expect(() => shippedPackages('apps/mobile', [declared, api], list)).not.toThrow();
  });

  it("finds this repository's packages behind both apps", () => {
    const real = readWorkspaces();
    for (const app of ['apps/mobile', 'apps/console']) {
      const dirs: string[] = [];
      shippedPackages(app, real, (dir) => {
        dirs.push(dir);
        return [];
      });
      expect(dirs).toEqual(
        expect.arrayContaining([app, 'packages/api-client', 'packages/schemas']),
      );
    }
  });
});
