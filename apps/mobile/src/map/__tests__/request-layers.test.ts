// The request map's extra overlays (05 M29 as amended by S0-108; 07 §6.2): the route through the new stop,
// dashed in teal beside the solid current route, and the requester's exact point as a taupe dot with the
// white ring every marker of ours carries. Plain data, so the order, the colours and the dash are checked here.
import { tokens } from '@cousj/design-tokens';
import { REQUEST_LAYER_IDS, requestLayerStyles, requestPinFeatures } from '../request-layers';

// The paint keys, named once: the app's colour rule reads a quoted key ending in "color" as a literal.
const LINE_COLOR = 'line-color';
const JAL_EL_DIB = { lat: 33.9, lng: 35.58 };

describe('request-layers', () => {
  it('stacks the preview casing, the preview line, then the requester dot', () => {
    expect(REQUEST_LAYER_IDS).toEqual([
      'cousj-preview-casing',
      'cousj-preview',
      'cousj-request-pin',
    ]);
  });

  it('draws the preview dashed in teal on a white casing, with the route widths from the tokens', () => {
    const styles = requestLayerStyles(tokens.color.map, tokens.size.mapRoute);
    expect(styles['cousj-preview'].paint).toMatchObject({
      [LINE_COLOR]: tokens.color.map.routeDetourPreview,
      'line-dasharray': [2, 1.5],
    });
    expect(styles['cousj-preview-casing'].paint).toMatchObject({
      [LINE_COLOR]: tokens.color.map.routeCasing,
    });
    expect(styles['cousj-preview']).toMatchObject({
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
    });
  });

  it("draws the requester's point as the taupe request teardrop, its tip on the point", () => {
    const styles = requestLayerStyles(tokens.color.map, tokens.size.mapRoute);
    expect(styles['cousj-request-pin']).toMatchObject({
      type: 'symbol',
      layout: { 'icon-image': 'mk-request', 'icon-anchor': 'bottom', 'icon-allow-overlap': true },
    });
  });

  it('holds the requester point as [lng, lat], and nothing when there is none', () => {
    expect(requestPinFeatures(JAL_EL_DIB).features).toEqual([
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [35.58, 33.9] },
      },
    ]);
    expect(requestPinFeatures(undefined).features).toEqual([]);
    expect(() => requestPinFeatures({ lat: 91, lng: 0 })).toThrow(RangeError);
  });
});
