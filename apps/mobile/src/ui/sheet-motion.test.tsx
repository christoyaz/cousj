// Every sheet moves through the library's animated path, also when the OS asks for reduced motion (05 §4.9:
// Reduce Motion snaps). With the library's own reduced-motion path the map sheet vanished when its peek grew
// (Android run 51633323061, map/no-map). Jest's sheet draws no motion: the phone flow is the proof of that.
import BottomSheet, { BottomSheetModal } from '@gorhom/bottom-sheet';
import { waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Text } from 'react-native';
import { renderWithI18n } from '../test/render';
import { AppBottomSheet } from './AppBottomSheet';
import { ConfirmSheet } from './ConfirmSheet';
import { MandatorySheet } from './MandatorySheet';
import { ModalSheet } from './ModalSheet';

interface Motion {
  overrideReduceMotion?: string;
  animationConfigs?: { duration?: number };
}

const SHEETS = [
  ['AppBottomSheet', BottomSheet, <AppBottomSheet peek={<Text>a</Text>} bar={<Text>b</Text>} />],
  [
    'ModalSheet',
    BottomSheetModal,
    <ModalSheet visible onDismiss={jest.fn()}>
      <Text>a</Text>
    </ModalSheet>,
  ],
  [
    'MandatorySheet',
    BottomSheetModal,
    <MandatorySheet visible>
      <Text>a</Text>
    </MandatorySheet>,
  ],
  [
    'ConfirmSheet',
    BottomSheetModal,
    <ConfirmSheet
      visible
      title="Title"
      confirm={{ label: 'Yes', onPress: jest.fn() }}
      cancelLabel="No"
      onCancel={jest.fn()}
    />,
  ],
] as const;

afterEach(() => jest.restoreAllMocks());

describe.each(SHEETS)('%s', (_name, library, sheet) => {
  async function motion(reduced: boolean): Promise<() => Motion> {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
    const draw = jest.spyOn(library.prototype as { render: () => unknown }, 'render');
    await renderWithI18n(sheet);
    return () => (draw.mock.contexts.at(-1) as { props: Motion }).props;
  }

  it('never takes the library’s reduced-motion path', async () => {
    const props = await motion(false);
    expect(props().overrideReduceMotion).toBe('never');
    expect(props().animationConfigs).toBeUndefined();
  });

  it('snaps in 1 ms when the OS asks for reduced motion', async () => {
    const props = await motion(true);
    await waitFor(() => expect(props().animationConfigs).toEqual({ duration: 1 }));
    expect(props().overrideReduceMotion).toBe('never');
  });
});
