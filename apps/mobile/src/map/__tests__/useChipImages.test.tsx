// useChipImages (07 §6.4 "Chip images"; B14b): draws each chip once through the native module and hands MapLibre's
// `Images` only the files that have arrived. A build without the module, or a draw that fails, draws nothing.
import { tokens } from '@cousj/design-tokens';
import { renderHook, waitFor } from '@testing-library/react-native';
import { chipScale, type ChipImage } from '../chip-images';
import { stopChipRequest, type ChipColours, type ChipPort } from '../chip-render';
import { useChipImages } from '../useChipImages';

const COLOURS: ChipColours = {
  label: tokens.color.map.label,
  labelAlt: tokens.color.map.labelAlt,
  mine: tokens.color.map.pinMine,
  fill: tokens.color.map.chip,
  shadow: tokens.color.map.routeAlt,
};
const SCALE = chipScale(1, 3, false);
const drawn = (uri: string): ChipImage => ({ uri, width: 34, height: 34, pixelRatio: 3 });

function port(fail = false) {
  let n = 0;
  return {
    render: jest.fn(() =>
      fail ? Promise.reject(new Error('no canvas')) : Promise.resolve(drawn(`file://c/${++n}.png`)),
    ),
    remove: jest.fn(() => Promise.resolve()),
  } satisfies ChipPort;
}

describe('stopChipRequest', () => {
  it('draws another rider as a 22 dp circle with a 2.5 dp ring, the number bold', () => {
    const request = stopChipRequest(2, false, SCALE, COLOURS);
    expect(request.id).toBe('mk-stop-2@1x3');
    expect(request.spec).toMatchObject({
      kind: 'stopNumber',
      runs: [{ text: '2', bold: true }],
      ink: 'label',
      circle: { diameter: 22, ringWidth: 2.5 },
      colours: {
        ink: COLOURS.label,
        fill: COLOURS.fill,
        ring: COLOURS.label,
        shadow: COLOURS.shadow,
      },
    });
  });

  it('draws my own stop as a 24 dp circle with a 3 dp teal ring and a teal number', () => {
    const request = stopChipRequest(1, true, SCALE, COLOURS);
    expect(request.id).toBe('mk-stop-you-1@1x3');
    expect(request.spec).toMatchObject({
      circle: { diameter: 24, ringWidth: 3 },
      colours: { ink: COLOURS.mine, ring: COLOURS.mine },
    });
  });
});

describe('useChipImages', () => {
  const requests = [stopChipRequest(1, false, SCALE, COLOURS)];

  it('draws each chip once and returns it in the shape of MapLibre Images', async () => {
    const native = port();
    const view = await renderHook(() => useChipImages(requests, native));
    await waitFor(() =>
      expect(view.result.current).toEqual({
        'mk-stop-1@1x3': { source: { uri: 'file://c/1.png', scale: 3 } },
      }),
    );
    await view.rerender(undefined);
    expect(native.render).toHaveBeenCalledTimes(1);
  });

  it('returns nothing on a build without the native module', async () => {
    const view = await renderHook(() => useChipImages(requests, null));
    expect(view.result.current).toEqual({});
  });

  it('returns nothing for a chip that failed to draw, and does not throw', async () => {
    const native = port(true);
    const view = await renderHook(() => useChipImages(requests, native));
    await waitFor(() => expect(native.render).toHaveBeenCalled());
    expect(view.result.current).toEqual({});
  });
});
