import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';
import { analyze, DEV_ONLY, screenName, sourceStrings, STORED_DATA } from './analyze.ts';
import { exitCode, reportLines, screened, shippedSources, textCount } from './analyze.ts';

const catalogue = {
  'trip.seats': '{{count}} seats left',
  'trip.title': 'Your trip',
  'trip.line': '{{from}} {{to}}',
  'console.save': 'Save',
};
const literals = sourceStrings(
  new Map([
    [
      'apps/mobile/src/features/trip/Trip.tsx',
      `// 'In a comment'
       const a = 'Leaving soon'; const route = 'help';
       return <Text>Pick up</Text>;`,
    ],
  ]),
);
const run = (...texts: { text: string; clip?: boolean }[]) =>
  analyze(
    [{ file: '/r/apps/mobile/src/features/trip/__tests__/Trip.test.tsx', texts }],
    catalogue,
    literals,
    "const row = { key: 'trip.window' };",
  );

describe('pseudo check: what a rendered text says about the catalogue', () => {
  it('reads the quoted and JSX strings of the sources, not the comments', () => {
    expect([...literals.keys()]).toEqual(['Leaving soon', 'help', 'Pick up']);
  });

  it('reports a text written in the source and not in the catalogue', () => {
    expect(run({ text: 'Leaving soon' }, { text: ' Pick up ' }).hardCoded).toEqual([
      { screen: 'mobile: features/trip/Trip', text: 'Leaving soon' },
      { screen: 'mobile: features/trip/Trip', text: 'Pick up' },
    ]);
  });

  it('leaves alone catalogue texts, data and one-word stubs', () => {
    const found = run(
      { text: '3 seats left' },
      { text: 'Your trip' },
      { text: 'Maya Khoury' },
      { text: 'help' },
      { text: '07:45' },
    );
    expect(found).toEqual({ hardCoded: [], missingKeys: [], mayBeCut: [] });
  });

  it('does not let a template of placeholders only explain everything', () => {
    expect(run({ text: 'Leaving soon' }).hardCoded).toHaveLength(1);
  });

  it('reports a key shown instead of its text', () => {
    expect(run({ text: 'trip.gone' }, { text: 'usj.edu.lb' }).missingKeys).toEqual([
      { screen: 'mobile: features/trip/Trip', text: 'trip.gone' },
    ]);
  });

  it('takes a dotted word the tests hold as data, not as a lost key', () => {
    expect(run({ text: 'trip.window' }).missingKeys).toEqual([]);
  });

  it('lists catalogue texts on a line limit, with the longer text, once per key', () => {
    const found = run(
      { text: 'Your trip', clip: true },
      { text: '2 seats left', clip: true },
      { text: '3 seats left', clip: true },
      { text: 'Maya Khoury', clip: true },
    );
    expect(found.mayBeCut).toEqual([
      { key: 'trip.title', screen: 'mobile: features/trip/Trip', text: 'Your trip', longer: 14 },
      { key: 'trip.seats', screen: 'mobile: features/trip/Trip', text: '2 seats left', longer: 18 },
    ]);
  });

  it('reports a source text that a broad template of the catalogue also fits', () => {
    const found = analyze(
      [{ file: 'apps/mobile/src/a.test.tsx', texts: [{ text: 'Tap to retry' }] }],
      { 'a.route': '{{campus}} to {{place}}' },
      sourceStrings(new Map([['a.ts', "const a = 'Tap to retry';"]])),
      '',
    );
    expect(found.hardCoded).toEqual([{ screen: 'mobile: a', text: 'Tap to retry' }]);
  });

  it('reads template strings, escaped quotes and JSX text over two lines', () => {
    const code = [
      'const a = `Read more`;',
      "const b = 'Don\\'t leave';",
      'const c = (',
      '  <Text>',
      '    Seats are',
      '    all taken',
      '  </Text>',
      ');',
    ].join('\n');
    expect([...sourceStrings(new Map([['a.tsx', code]])).keys()]).toEqual([
      'Read more',
      "Don't leave",
      'Seats are all taken',
    ]);
  });

  it('finds a key shown inside a longer line', () => {
    expect(run({ text: 'trip.gone · 07:45' }).missingKeys).toEqual([
      { screen: 'mobile: features/trip/Trip', text: 'trip.gone' },
    ]);
  });

  it('names a screen from a Windows path too', () => {
    expect(screenName('C:\\r\\apps\\mobile\\src\\f\\__tests__\\T.test.tsx')).toBe('mobile: f/T');
  });

  it('reports a catalogue key shown raw, even when a test holds it or a template fits the line', () => {
    const found = analyze(
      [
        {
          file: 'apps/mobile/src/a.test.tsx',
          texts: [{ text: 'trip.title' }, { text: 'trip.lost seats left' }, { text: 'trip.tit' }],
        },
      ],
      catalogue,
      literals,
      "t('trip.title')",
    );
    expect(found.missingKeys.map((finding) => finding.text)).toEqual([
      'trip.title',
      'trip.lost',
      'trip.tit',
    ]);
  });
});

describe('pseudo check: what is not a shipped label', () => {
  it('leaves out the developer gallery, its screens and its sample texts', () => {
    expect(DEV_ONLY.test('apps/mobile/src/features/gallery/samples.ts')).toBe(true);
    expect(DEV_ONLY.test('apps/mobile/src/features/gallery/__tests__/gallery.test.tsx')).toBe(true);
    expect(DEV_ONLY.test('C:\\r\\apps\\mobile\\src\\features\\gallery\\x.tsx')).toBe(true);
    expect(DEV_ONLY.test('apps/mobile/src/features/home/Home.tsx')).toBe(false);
  });

  it('takes a stored district (02 §6.2.2) as data, not as a label written in the source', () => {
    const source = readFileSync(
      join(repoRoot, 'apps/console/src/pages/campuses/gate-draft.ts'),
      'utf8',
    );
    const list = /DISTRICTS = \[([^\]]*)\]/.exec(source)?.[1] ?? '';
    expect(STORED_DATA).toEqual([...list.matchAll(/'([^']+)'/g)].map((match) => match[1]));
    const found = analyze(
      [
        {
          file: 'apps/console/src/a.test.tsx',
          texts: [{ text: 'Metn' }, { text: 'Leaving soon' }],
        },
      ],
      catalogue,
      sourceStrings(
        new Map([
          ['apps/console/src/pages/campuses/gate-draft.ts', "const d = 'Metn';"],
          ['a.ts', "const l = 'Leaving soon';"],
        ]),
      ),
      '',
    );
    expect(found.hardCoded.map((finding) => finding.text)).toEqual(['Leaving soon']);
  });
});

describe('pseudo check: what the run reads and says', () => {
  it('still reports a district name written as a label elsewhere', () => {
    const found = analyze(
      [{ file: 'apps/console/src/a.test.tsx', texts: [{ text: 'Tripoli' }] }],
      catalogue,
      sourceStrings(new Map([['apps/console/src/pages/Mfa.tsx', "const l = 'Tripoli';"]])),
      '',
    );
    expect(found.hardCoded.map((finding) => finding.text)).toEqual(['Tripoli']);
  });

  const harvest = (file: string, ...texts: string[]) => ({
    file,
    texts: texts.map((text) => ({ text })),
  });

  it('screens out the gallery and the harvest’s own tests', () => {
    const kept = harvest('apps/mobile/src/features/home/__tests__/Home.test.tsx', 'a');
    expect(
      screened([
        kept,
        harvest('apps/mobile/src/features/gallery/__tests__/gallery.test.tsx', 'b'),
        harvest('apps/mobile/src/test/__tests__/pseudo-harvest.test.tsx', 'c'),
      ]),
    ).toEqual([kept]);
    expect(textCount([kept, harvest('apps/console/src/pseudo-harvest.test.ts', 'c')])).toBe(1);
  });

  it('reads shipped sources and tests apart', () => {
    expect(
      shippedSources([
        'apps/mobile/src/features/home/Home.tsx',
        'apps/mobile/src/features/home/__tests__/Home.test.tsx',
        'apps/mobile/src/features/gallery/samples.ts',
        'apps/mobile/src/test/pseudo-harvest.ts',
        'packages/i18n/en.json',
      ]),
    ).toEqual({
      shipped: ['apps/mobile/src/features/home/Home.tsx'],
      fixtures: ['apps/mobile/src/features/home/__tests__/Home.test.tsx'],
    });
  });

  it('says what it found, and fails on a finding, a failed test or an app without texts', () => {
    const none = { hardCoded: [], missingKeys: [], mayBeCut: [] };
    const one = [{ screen: 's', text: 'Hi there' }];
    const cut = [{ screen: 's', text: 'Save', key: 'console.save', longer: 7 }];
    expect(
      reportLines(
        { hardCoded: one, missingKeys: one, mayBeCut: cut },
        new Map([['Hi there', ['a.tsx']]]),
      ),
    ).toEqual([
      '\nTexts written in the source, not in en.json: 1',
      '  s  "Hi there" (a.tsx)',
      '\nKeys shown as text: 1',
      '  s  Hi there',
      '\nOn a line limit, check on a device or browser: 1',
      '  s  console.save "Save" (about 7 letters once longer)',
    ]);
    const ok = { testsFailed: false, lostApp: false };
    expect(exitCode(none, ok)).toBe(0);
    expect(exitCode({ ...none, mayBeCut: cut }, ok)).toBe(0);
    expect(exitCode({ ...none, hardCoded: one }, ok)).toBe(1);
    expect(exitCode({ ...none, missingKeys: one }, ok)).toBe(1);
    expect(exitCode(none, { ...ok, testsFailed: true })).toBe(1);
    expect(exitCode(none, { ...ok, lostApp: true })).toBe(1);
  });
});
