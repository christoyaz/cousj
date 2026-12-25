// The other drivers on Search results (07 §5.3): grey lines, hollow circles and their grey-ink chips.
import { tokens } from '@cousj/design-tokens';
import { otherLineFeatures, otherPointFeatures, otherLayers } from '../other-layers';

const A = { lat: 33.9822, lng: 35.6178 };
const B = { lat: 33.8653, lng: 35.5632 };

describe('the other drivers on the map', () => {
  it('draws each piece of each route, and a point per driver with a chip only when it has words', () => {
    const others = [
      { at: A, parts: [[A, B]], text: 'Pickup 07:24' },
      { at: B, parts: [[A]] },
    ];
    expect(otherLineFeatures(others).features).toHaveLength(1);
    expect(otherPointFeatures(others).features.map((f) => f.properties)).toEqual([
      { text: 'Pickup 07:24' },
      {},
    ]);
  });

  it('writes the chip in the grey chip ink, over a circle and a grey line', () => {
    const layers = otherLayers(tokens.color.map, tokens.size.mapRoute, 1);
    expect(Object.values(layers.chips.paint)).toEqual([tokens.color.map.labelAlt]);
    expect(layers.chips.filter).toEqual(['has', 'text']);
    expect(layers.starts.layout['icon-image']).toBe('mk-other');
    expect(Object.values(layers.line.paint)).toContain(tokens.color.map.routeAlt);
  });
});
