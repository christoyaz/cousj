// Each first-run tick row keeps a 48 dp target: without a gap the later row takes the shared slop, leaving the
// first 36 dp (07 §9.1 2.5.8: 48 dp).
import { screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { CharterScreen } from '../../../features/onboarding/screens/CharterScreen';
import { DriverAttestationScreen } from '../../../features/onboarding/screens/DriverAttestationScreen';
import { renderWithI18n } from '../../../test/render';

type Node = ReturnType<typeof screen.getByRole>;

/** The height a finger can hit: the row, its slop above, and the part of the slop below the next row leaves. */
function target() {
  const [row, next] = screen.getAllByRole('checkbox', { checked: false });
  if (row === undefined || next === undefined) throw new Error('two tick boxes');
  const inner = row.children[0] as Node;
  const style = StyleSheet.flatten(inner.props.style as ViewStyle);
  const gap = Number(StyleSheet.flatten(row.parent?.props.style as ViewStyle)?.gap ?? 0);
  const slop = row.props.hitSlop as { top: number; bottom: number };
  const nextSlop = next.props.hitSlop as { top: number };
  return Number(style.minHeight) + slop.top + Math.min(slop.bottom, gap - nextSlop.top);
}

it('tick boxes: the terms tick box keeps a 48 dp target (Before you start)', async () => {
  await renderWithI18n(
    <CharterScreen documents={[]} onContinue={() => undefined} onSignOut={() => undefined} />,
  );
  expect(target()).toBeGreaterThanOrEqual(48);
});

it('tick boxes: the licence tick box keeps a 48 dp target (Before you drive)', async () => {
  await renderWithI18n(<DriverAttestationScreen onConfirm={() => undefined} />);
  expect(target()).toBeGreaterThanOrEqual(48);
});
