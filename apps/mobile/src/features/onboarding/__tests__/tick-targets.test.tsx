// the two first-run tick rows are 36 dp with a 6 dp hitSlop above and below and no gap. The later
// sibling wins the shared strip, so the first row's real target is 30 + 6 = 36 dp (07 §9.1 2.5.8: 48 dp).
import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { CharterScreen } from '../../../features/onboarding/screens/CharterScreen';
import { DriverAttestationScreen } from '../../../features/onboarding/screens/DriverAttestationScreen';
import { renderWithI18n } from '../../../test/render';

type Node = ReturnType<typeof screen.getByRole>;

function target(row: Node, next: Node) {
  // Paper draws the row's size on the view inside the pressable.
  const inner = row.children[0] as Node;
  const s = StyleSheet.flatten(inner.props.style);
  const gap = Number(StyleSheet.flatten(row.parent!.props.style)?.gap ?? 0);
  const height = Number(s.minHeight);
  const slop = row.props.hitSlop as { top: number; bottom: number };
  const nextTop = (next.props.hitSlop as { top: number }).top;
  return height + slop.top + Math.min(slop.bottom, gap - nextTop);
}

it('tick boxes: the terms tick box keeps a 48 dp target (Before you start)', async () => {
  await renderWithI18n(
    <CharterScreen documents={[]} onContinue={() => undefined} onSignOut={() => undefined} />,
  );
  const [first, second] = screen.getAllByRole('checkbox', { checked: false });
  expect(target(first!, second!)).toBeGreaterThanOrEqual(48);
});

it('tick boxes: the licence tick box keeps a 48 dp target (Before you drive)', async () => {
  await renderWithI18n(<DriverAttestationScreen onConfirm={() => undefined} />);
  const [first, second] = screen.getAllByRole('checkbox', { checked: false });
  expect(target(first!, second!)).toBeGreaterThanOrEqual(48);
});
