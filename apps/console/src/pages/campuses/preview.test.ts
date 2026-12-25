// The C07 map preview's pure rules (design 06 §9.7, S0-138): what is drawn for a point and an outline (a 300 m
// circle when there is none), the view that holds it, and the bundled style filled from the public map config.
import { describe, expect, it } from 'vitest';
import { campusShapes, filledStyle, previewUrls } from './preview';

const POINT: [number, number] = [35.56, 33.86];
const outline = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [35.55, 33.85],
      [35.57, 33.85],
      [35.57, 33.87],
      [35.55, 33.85],
    ] as [number, number][],
  ],
};
const metres = ([x, y]: number[]) => {
  const north = ((y ?? 0) - POINT[1]) * 111_195;
  const east = ((x ?? 0) - POINT[0]) * 111_195 * Math.cos((POINT[1] * Math.PI) / 180);
  return Math.hypot(north, east);
};

describe('the shapes', () => {
  it('draws the point and the outline, and frames the outline', () => {
    const shapes = campusShapes(POINT, outline);
    expect(shapes.data.features.map((f) => f.geometry.type)).toEqual(['Polygon', 'Point']);
    expect(shapes.data.features[0]?.geometry).toEqual(outline);
    expect(shapes.bounds).toEqual([
      [35.55, 33.85],
      [35.57, 33.87],
    ]);
  });

  it('draws a 300 m circle around the point when there is no outline', () => {
    const [area] = campusShapes(POINT, null).data.features;
    if (area?.geometry.type !== 'Polygon') throw new Error('no circle');
    const ring = area.geometry.coordinates[0] ?? [];
    expect(ring.length).toBeGreaterThan(32);
    expect(ring[0]).toEqual(ring.at(-1));
    for (const vertex of ring) expect(metres(vertex)).toBeCloseTo(300, 0);
  });

  it('frames the point too when it lies outside the outline', () => {
    expect(campusShapes([35.6, 33.9], outline).bounds).toEqual([
      [35.55, 33.85],
      [35.6, 33.9],
    ]);
  });

  it('draws only the point while the outline text is not a polygon', () => {
    const shapes = campusShapes(POINT, undefined);
    expect(shapes.data.features.map((f) => f.geometry.type)).toEqual(['Point']);
  });
});

const self = {
  source: 'self' as const,
  tilesUrl: 'pmtiles://https://tiles.example.test/lebanon-20261201.pmtiles',
  glyphsUrl: 'https://tiles.example.test/fonts/',
  spriteUrl: 'https://tiles.example.test/sprites/ofm',
};

const fail = () => {
  throw new Error('no URLs');
};

describe('the map config', () => {
  it('uses our own tiles only: the console CSP allows no third party', () => {
    expect(previewUrls(self)).toEqual({
      tilesUrl: self.tilesUrl,
      glyphsUrl: 'https://tiles.example.test/fonts',
      spriteUrl: self.spriteUrl,
    });
    expect(previewUrls({ source: 'openfreemap' })).toBeNull();
    expect(previewUrls(null)).toBeNull();
  });

  it.each([
    'javascript:alert(1)',
    'file:///etc/passwd',
    'https://tiles.example.test/a b',
    'https://tiles.example.test/"x',
    'cousj-config://map.glyphs_url',
    'pmtiles://cousj',
  ])('refuses %s', (url) => {
    expect(previewUrls({ ...self, glyphsUrl: url })).toBeNull();
    expect(previewUrls({ ...self, tilesUrl: url })).toBeNull();
  });

  it('sets each URL as a value on a copy of the style', () => {
    const style = {
      sources: { openmaptiles: { type: 'vector', url: 'cousj-config://map.tiles_url' } },
      glyphs: 'cousj-config://map.glyphs_url/{fontstack}/{range}.pbf',
      sprite: 'cousj-config://map.sprite_url',
    };
    const before = JSON.stringify(style);
    expect(filledStyle(style, previewUrls(self) ?? fail())).toEqual({
      sources: { openmaptiles: { type: 'vector', url: self.tilesUrl } },
      glyphs: 'https://tiles.example.test/fonts/{fontstack}/{range}.pbf',
      sprite: self.spriteUrl,
    });
    expect(JSON.stringify(style)).toBe(before);
  });
});
