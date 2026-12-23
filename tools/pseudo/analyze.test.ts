import { describe, expect, it } from 'vitest';
import { analyze, sourceStrings } from './analyze.ts';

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
});
