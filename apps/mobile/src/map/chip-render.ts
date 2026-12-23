// The bridge to the local native module `modules/chip-image` (07 §6.4 "Chip images"; B14b): what it is asked to
// draw, with every colour a token passed from here (the native code names none). A build without the module (an
// older development build, Jest) has no port, and nothing that needs a drawn image is shown.
import { requireOptionalNativeModule } from 'expo';
import {
  CHIP_STYLE_VERSION,
  numberedMarkerId,
  type ChipImage,
  type ChipInk,
  type ChipScale,
  type ChipSpec,
} from './chip-images';
import { MARKER_IMAGE } from './route-layers';

/** The token colours a chip or a numbered circle is drawn in. */
export interface ChipColours {
  label: string;
  labelAlt: string;
  /** The viewer's own stop: `map.pinMine`. */
  mine: string;
  fill: string;
  shadow: string;
}

/** What the module is handed: the spec, its colours and, for a numbered stop, its circle. */
export type NativeChipSpec = ChipSpec & {
  colours: { ink: string; fill: string; ring: string; shadow: string };
  circle?: { diameter: number; ringWidth: number };
};

export interface ChipPort {
  render(spec: NativeChipSpec): Promise<ChipImage>;
  /** Deletes a file that left the cache. */
  remove(uri: string): Promise<void>;
}

interface NativeModuleShape {
  renderChipImage(spec: NativeChipSpec): Promise<ChipImage>;
  removeChipImage(uri: string): Promise<void>;
}

const native = requireOptionalNativeModule<NativeModuleShape>('ChipImage');

export const NATIVE_CHIPS: ChipPort | null =
  native === null
    ? null
    : {
        render: (spec) => native.renderChipImage(spec),
        remove: (uri) => native.removeChipImage(uri),
      };

/** One image to draw: the style image id a layer names, and what is drawn under it. */
export interface ChipRequest {
  id: string;
  spec: NativeChipSpec;
}

/** 07 §5.3's numbered stop: 22 dp with a 2.5 dp ring; my own 24 dp with a 3 dp teal ring and number. */
export function stopChipRequest(
  n: number,
  mine: boolean,
  scale: ChipScale,
  colours: ChipColours,
): ChipRequest {
  const ink: ChipInk = 'label';
  const colour = mine ? colours.mine : colours.label;
  return {
    id: numberedMarkerId(MARKER_IMAGE.stop(n, mine), scale),
    spec: {
      ...scale,
      kind: 'stopNumber',
      ink,
      runs: [{ text: String(n), bold: true }],
      styleVersion: CHIP_STYLE_VERSION,
      colours: { ink: colour, fill: colours.fill, ring: colour, shadow: colours.shadow },
      circle: mine ? { diameter: 24, ringWidth: 3 } : { diameter: 22, ringWidth: 2.5 },
    },
  };
}
