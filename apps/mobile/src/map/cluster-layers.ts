// Home's campus clusters (07 §6.4 item 5, S0-47): pins that would overlap become one pin with a white count and
// a chip naming up to three of them, "3 campuses · CSM, CSH, CIS". Each campus feature carries a bit for its
// place in display order, so a cluster's summed `mask` names its members in that order.
import type { tokens } from '@cousj/design-tokens';
import { campusChipLayer } from './chip-layers';
import { PIN_TIP_OFFSET } from './route-layers';

type MapColors = typeof tokens.color.map;
/** The i18n words: the count alone when `codes` is null. */
export type ClusterWords = (count: number, codes: string | null) => string;

export const CLUSTER_IMAGE = 'mk-cluster';
export const CLUSTER_LAYER_IDS = {
  pin: 'cousj-campus-cluster',
  chip: 'cousj-campus-cluster-labels',
} as const;
export const CLUSTER_SOURCE_OPTIONS = {
  cluster: true,
  clusterRadius: 32,
  clusterMaxZoom: 14,
  clusterMinPoints: 2,
  clusterProperties: { mask: ['+', ['get', 'bit']] },
} as const;

const NAMED = 3;
const COUNT_SIZE = 14;
/** From the teardrop's tip up to the middle of its head, in dp. */
const HEAD_CENTRE = 23.5;
const TEXT_COLOR = 'text-color';

/** Every set of two to `NAMED` of the campuses, as its mask and codes. */
function sets(codes: readonly string[]): { mask: number; codes: string[] }[] {
  let all: { mask: number; codes: string[] }[] = [{ mask: 0, codes: [] }];
  codes.forEach((code, i) => {
    const grown = all
      .filter((set) => set.codes.length < NAMED)
      .map((set) => ({ mask: set.mask + 2 ** i, codes: [...set.codes, code] }));
    all = [...all, ...grown];
  });
  return all.filter((set) => set.codes.length >= 2);
}

export function clusterText(
  codes: readonly string[],
  words: ClusterWords,
): readonly unknown[] | string {
  // Under two campuses nothing clusters, and MapLibre rejects a `match` with no arm.
  if (codes.length < 2) return '';
  const counts = codes.map((_, i) => i + 1).filter((count) => count > NAMED);
  const beyond =
    counts.length === 0
      ? ''
      : [
          'match',
          ['get', 'point_count'],
          ...counts.flatMap((count) => [count, words(count, null)]),
          '',
        ];
  const named = sets(codes).flatMap((set) => [
    set.mask,
    words(set.codes.length, set.codes.join(', ')),
  ]);
  return ['match', ['get', 'mask'], ...named, beyond];
}

export function clusterLayers(
  colors: MapColors,
  codes: readonly string[],
  words: ClusterWords,
  textScale: number,
) {
  const chip = campusChipLayer(colors, textScale);
  const clustered = ['has', 'point_count'] as const;
  return {
    pin: {
      type: 'symbol' as const,
      filter: clustered,
      layout: {
        'icon-image': CLUSTER_IMAGE,
        'icon-anchor': 'bottom' as const,
        'icon-offset': [0, PIN_TIP_OFFSET] as const,
        'icon-allow-overlap': true,
        'text-field': ['to-string', ['get', 'point_count']] as const,
        'text-font': ['Noto Sans Bold'],
        // The count stays inside its pin, so it does not grow with the text size.
        'text-size': COUNT_SIZE,
        'text-offset': [0, -HEAD_CENTRE / COUNT_SIZE] as const,
        'text-allow-overlap': true,
      },
      paint: { [TEXT_COLOR]: colors.chip },
    },
    chip: {
      ...chip,
      filter: clustered,
      layout: { ...chip.layout, 'text-field': clusterText(codes, words) },
    },
  };
}
