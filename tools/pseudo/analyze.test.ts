import { describe, expect, it } from 'vitest';
import { analyze, screenName, sourceStrings } from './analyze.ts';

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
