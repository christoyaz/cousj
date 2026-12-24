// The campus cluster pin and its chip on Home (07 §6.4 item 5, S0-47).
import { tokens } from '@cousj/design-tokens';
import { clusterLayers, clusterText } from '../cluster-layers';

const CODES = ['CSM', 'CSH', 'CIS', 'CST'];
const words = (count: number, codes: string | null) =>
  codes === null ? `${String(count)} campuses` : `${String(count)} campuses · ${codes}`;

describe('clusterText', () => {
  it('names up to three campuses in display order, from the mask, and counts beyond that', () => {
    const [kind, input, ...arms] = clusterText(CODES, words) as unknown[];
    expect(kind).toBe('match');
    expect(input).toEqual(['get', 'mask']);
    const at = (mask: number) => {
      const i = arms.indexOf(mask);
      return i < 0 ? undefined : arms[i + 1];
    };
    expect(at(0b0111)).toBe('3 campuses · CSM, CSH, CIS');
    expect(at(0b1010)).toBe('2 campuses · CSH, CST');
    expect(at(0b1111)).toBeUndefined();
    expect(arms.at(-1)).toEqual(['match', ['get', 'point_count'], 4, '4 campuses', '']);
  });

  it('with two campuses there is nothing to count beyond', () => {
    const expression = clusterText(['CSM', 'CSH'], words) as unknown[];
    expect(expression.at(-1)).toBe('');
  });

  it('with one campus or none writes nothing: MapLibre refuses a match with no arm', () => {
    expect(clusterText(['CSM'], words)).toBe('');
    expect(clusterText([], words)).toBe('');
  });
});

describe('the cluster layers', () => {
  const layers = clusterLayers(tokens.color.map, ['CSM', 'CSH'], words, 1);

  it('draws the pin with its white count, and only for clusters', () => {
    expect(layers.pin.filter).toEqual(['has', 'point_count']);
    expect(layers.pin.layout).toMatchObject({
      'icon-image': 'mk-cluster',
      'text-field': ['to-string', ['get', 'point_count']],
    });
  });

  it('writes the chip beside it', () => {
    expect(layers.chip.filter).toEqual(['has', 'point_count']);
    expect(layers.chip.layout['icon-image']).toBe('mk-chip');
  });
});
