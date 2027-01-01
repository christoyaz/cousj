// A wrapper that dims while its row is off must be a real native view in both states. At opacity 1 React Native
// flattens a plain View away, so switching `disabled` moves its text to another parent; on a screen that is leaving
// (Save, then back) Android refuses that move and the app crashes ("View already has a parent", e1-01, 28 Dec 2026).
// A component test cannot see the crash, only the prop that keeps the view in place.
import { screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { StyleSheet, Text, type ViewStyle } from 'react-native';
import { renderWithI18n } from '../test/render';
import { Card } from './Card';
import { ListRow } from './ListRow';
import { QuickReplies } from './QuickReplies';
import { RadioRow } from './RadioRow';
import { SwitchRow } from './SwitchRow';

const nothing = () => undefined;
const LABEL = 'A row';

const ROWS: [string, (disabled: boolean) => ReactElement][] = [
  [
    'SwitchRow',
    (disabled) => (
      <SwitchRow label={LABEL} checked={false} onChange={nothing} disabled={disabled} />
    ),
  ],
  ['ListRow', (disabled) => <ListRow title={LABEL} onPress={nothing} disabled={disabled} />],
  [
    'RadioRow',
    (disabled) => <RadioRow label={LABEL} checked={false} onPress={nothing} disabled={disabled} />,
  ],
  [
    'Card',
    (disabled) => (
      <Card disabled={disabled}>
        <Text>{LABEL}</Text>
      </Card>
    ),
  ],
  [
    'QuickReplies',
    (disabled) => (
      <QuickReplies replies={[{ code: 'ok', label: LABEL }]} onSend={nothing} disabled={disabled} />
    ),
  ],
];

/** The views that carry the row's dimming. */
const dimmers = () =>
  screen.root?.queryAll(
    (node) =>
      node.type === 'View' &&
      StyleSheet.flatten(node.props['style'] as ViewStyle)?.opacity !== undefined,
  ) ?? [];

describe.each(ROWS)('%s', (_, row) => {
  it.each([false, true])('keeps its dimming view in place (disabled: %s)', async (disabled) => {
    await renderWithI18n(row(disabled));
    expect(dimmers().length).toBeGreaterThan(0);
    for (const view of dimmers()) expect(view.props['collapsable']).toBe(false);
  });
});
