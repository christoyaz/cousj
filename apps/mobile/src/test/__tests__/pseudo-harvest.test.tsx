import { collected, installHarvest, record } from '../pseudo-harvest';

const [card, leaving, name, time, field, gone] = [
  'Your trip',
  'Leaving soon',
  'Maya',
  '07:45',
  'Message',
  'What happened?',
];

it('reads lines and accessible names, and marks what a line limit holds', () => {
  record({ accessibilityLabel: card, placeholder: field });
  record({ numberOfLines: 1, children: { props: { children: leaving } } });
  record({ children: [name, ' · ', time, false, null] });
  expect(collected()).toEqual([
    { text: card },
    { text: field },
    { text: leaving, clip: true },
    { text: `${name} · ${time}` },
  ]);
});

it('records every element rendered, so a state the screen left is still read', () => {
  installHarvest();
  const runtime = jest.requireMock<typeof import('react/jsx-runtime')>('react/jsx-runtime');
  runtime.jsx('Text' as never, { children: gone });
  runtime.jsxs('View' as never, { accessibilityHint: name, children: [] });
  expect(collected().map((entry) => entry.text)).toEqual(expect.arrayContaining([gone, name]));
});
