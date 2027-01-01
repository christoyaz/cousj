// The marker images the route map registers (07 §6.4 "Marker images"; B14b part E): each id the layers name has
// a PNG at @1x, @2x and @3x, so Metro picks the one for the phone's density.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHIP_IMAGE } from '../chip-layers';
import { MARKER_IMAGES } from '../marker-images';
import { CLUSTER_IMAGE } from '../cluster-layers';
import { OTHER_IMAGE } from '../other-layers';
import { MARKER_IMAGE } from '../route-layers';

const DIR = join(__dirname, '../../../assets/map/markers');

describe('MARKER_IMAGES', () => {
  it('holds exactly the images the layers name', () => {
    expect(Object.keys(MARKER_IMAGES).sort()).toEqual(
      [
        MARKER_IMAGE.departure,
        MARKER_IMAGE.mine,
        MARKER_IMAGE.request,
        MARKER_IMAGE.campus,
        MARKER_IMAGE.campusBlock,
        CHIP_IMAGE,
        OTHER_IMAGE,
        CLUSTER_IMAGE,
        ...[1, 2, 3, 4].flatMap((n) => [MARKER_IMAGE.stop(n, false), MARKER_IMAGE.stop(n, true)]),
      ].sort(),
    );
  });

  it.each(Object.keys(MARKER_IMAGES))('has %s at @1x, @2x and @3x, each a PNG', (id) => {
    for (const suffix of ['', '@2x', '@3x']) {
      const path = join(DIR, `${id}${suffix}.png`);
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(path).subarray(1, 4).toString('ascii')).toBe('PNG');
    }
  });
});
