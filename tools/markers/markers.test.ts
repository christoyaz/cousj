import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, tokenColour } from '../brand/brand.ts';
import { repoRoot } from '../checks/lib/repo.ts';
import {
  MARKERS_DIR,
  MARKER_IDS,
  PIN_TIP_OFFSET,
  SCALES,
  checkMarkers,
  markerFiles,
  markerSvg,
} from './markers.ts';

// Design 07 §5.3 "Marker set" and §6.4 "Marker images": the PNGs of the route map, at @1x, @2x and @3x.
const at = (image: ReturnType<typeof decodePng>, x: number, y: number): number[] => [
  ...image.pixels.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4),
];
const hex = (rgb: number[]): string =>
  `#${rgb
    .slice(0, 3)
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
const file = (name: string) => {
  const found = markerFiles().find((f) => f.path === name);
  if (found === undefined) throw new Error(`no marker file ${name}`);
  return decodePng(found.png);
};

describe('the marker set', () => {
  it('has the ids the route layers name, each at @1x, @2x and @3x', () => {
    expect([...MARKER_IDS]).toEqual([
      'mk-start',
      'mk-pickup',
      'mk-campus',
      'mk-campus-block',
      // A trip has at most four seats, so four numbered stops, and my own in the "you" variant.
      'mk-stop-1',
      'mk-stop-2',
      'mk-stop-3',
      'mk-stop-4',
      'mk-stop-you-1',
      'mk-stop-you-2',
      'mk-stop-you-3',
      'mk-stop-you-4',
      'mk-chip',
      'mk-other',
      'mk-cluster',
      'mk-request',
    ]);
    expect([...SCALES]).toEqual([1, 2, 3]);
    expect(markerFiles().map((f) => f.path)).toEqual(
      MARKER_IDS.flatMap((id) => ['', '@2x', '@3x'].map((suffix) => `${id}${suffix}.png`)),
    );
  });

  it('draws sizes from 07 §5.3: a 28 dp circle, 30 x 40 dp teardrops, each with the 6 dp shadow margin', () => {
    // dp size of the image: the shape plus a 6 dp margin all round (map-lab's SH)
    expect(file('mk-start.png')).toMatchObject({ width: 40, height: 40 });
    expect(file('mk-pickup.png')).toMatchObject({ width: 42, height: 52 });
    expect(file('mk-campus.png')).toMatchObject({ width: 42, height: 52 });
    expect(file('mk-pickup@2x.png')).toMatchObject({ width: 84, height: 104 });
    expect(file('mk-campus@3x.png')).toMatchObject({ width: 126, height: 156 });
    expect(file('mk-start@3x.png')).toMatchObject({ width: 120, height: 120 });
  });

  it('draws a numbered stop as a white circle with a coloured ring and number (07 §5.3)', () => {
    // 22 dp with a 2.5 dp navy ring; my own 24 dp with a 3 dp teal ring; the 6 dp shadow margin round both
    expect(file('mk-stop-1.png')).toMatchObject({ width: 34, height: 34 });
    expect(file('mk-stop-you-1.png')).toMatchObject({ width: 36, height: 36 });
    for (const [name, centre, radius, token] of [
      ['mk-stop-1@3x.png', 17 * 3, 11, 'color.map.pinDriver'],
      ['mk-stop-you-1@3x.png', 18 * 3, 12, 'color.map.pinMine'],
    ] as const) {
      const image = file(name);
      // on the ring, left of the centre; between the ring and the number; on the number's stem
      expect(hex(at(image, centre - (radius - 1) * 3, centre))).toBe(tokenColour(token));
      expect(hex(at(image, centre - 6 * 3, centre))).toBe(tokenColour('color.map.chip'));
      expect(hex(at(image, centre + 2, centre))).toBe(tokenColour(token));
    }
  });

  it('draws the chip the map stretches round a text: a white pill with the shadow margin', () => {
    expect(file('mk-chip.png')).toMatchObject({ width: 112, height: 36 });
    expect(file('mk-other.png')).toMatchObject({ width: 32, height: 32 });
    expect(hex(at(file('mk-chip.png'), 56, 18))).toBe(tokenColour('color.map.chip'));
  });

  it("draws the requester's point as a taupe teardrop, the size of my own (07 §6.2, S0-108)", () => {
    expect(file('mk-request.png')).toMatchObject({ width: 42, height: 52 });
    expect(hex(at(file('mk-request.png'), 21, 34))).toBe(tokenColour('color.map.pinOther'));
  });

  it('draws each number differently', () => {
    const pixels = [1, 2, 3, 4].map((n) => file(`mk-stop-${String(n)}@3x.png`).pixels.join());
    expect(new Set(pixels).size).toBe(4);
  });

  it('makes the campus block an invisible 30 x 40 dp box, with every pixel transparent', () => {
    for (const [name, w, h] of [
      ['mk-campus-block.png', 30, 40],
      ['mk-campus-block@2x.png', 60, 80],
      ['mk-campus-block@3x.png', 90, 120],
    ] as const) {
      const image = file(name);
      expect({ w: image.width, h: image.height }).toEqual({ w, h });
      expect(image.pixels.every((v, i) => i % 4 !== 3 || v === 0)).toBe(true);
    }
  });

  it('colours each marker from the map tokens, with a white ring, stroke and glyph', () => {
    const start = file('mk-start.png');
    // on the ring, left of the disc (centre 20, 20; disc radius 14, ring 2.5 dp): white
    expect(hex(at(start, 20 - 13, 20))).toBe(tokenColour('color.ref.neutral.100'));
    // inside the ring, right of the glyph: the navy of pin.driver
    expect(hex(at(start, 20 + 10, 20))).toBe(tokenColour('color.map.pinDriver'));
    const pickup = file('mk-pickup.png');
    expect(hex(at(pickup, 21 + 9, 21))).toBe(tokenColour('color.map.pinMine'));
    const campus = file('mk-campus.png');
    expect(hex(at(campus, 21 + 9, 21))).toBe(tokenColour('color.map.pinCampus'));
    // a white glyph on the head: the person's head and the school's cap are white
    expect(hex(at(pickup, 21, 18))).toBe('#FFFFFF');
    expect(hex(at(campus, 21, 21))).toBe('#FFFFFF');
    // and the start's car glyph, whose body is on its centre
    expect(hex(at(start, 20, 21))).toBe('#FFFFFF');
  });

  it('puts each teardrop tip PIN_TIP_OFFSET dp above the image bottom, with the shadow below it', () => {
    expect(PIN_TIP_OFFSET).toBe(7);
    for (const name of ['mk-pickup@3x.png', 'mk-campus@3x.png']) {
      const image = file(name);
      // the lowest solid row of the centre column is the white stroke's round end, about half the 2.5 dp stroke below
      // the tip line (the image bottom less PIN_TIP_OFFSET) (a pin drawn 1 dp too high or low moves it 3 px)
      let lowest = -1;
      for (let y = 0; y < image.height; y++) if ((at(image, 21 * 3, y)[3] ?? 0) >= 128) lowest = y;
      const tipLine = image.height - PIN_TIP_OFFSET * 3;
      expect(lowest).toBeGreaterThanOrEqual(tipLine + 1);
      expect(lowest).toBeLessThanOrEqual(tipLine + 5);
      // and the shadow still shows under it
      expect(at(image, 21 * 3, lowest + 4)[3]).toBeGreaterThan(0);
    }
  });

  it('is self-contained, and every colour in it comes from the tokens', () => {
    const allowed = new Set(
      [
        'color.ref.neutral.100',
        'color.map.pinDriver',
        'color.map.pinMine',
        'color.map.pinCampus',
        'color.map.pinOther', // another member's request pin (07 §6.2)
        'color.map.routeAlt', // another driver's ring and car (07 §5.3)
        'color.sys.light.onPrimaryContainer',
      ].map(tokenColour),
    );
    for (const id of MARKER_IDS) {
      const svg = markerSvg(id);
      expect(svg).not.toMatch(/<image\b|href=|<text\b|\bstyle=/);
      for (const [, colour] of svg.matchAll(/(?:fill|stroke|flood-color)="(#[0-9A-Fa-f]{6})"/g)) {
        expect(allowed).toContain((colour ?? '').toUpperCase());
      }
    }
  });

  it('keeps the offset that route-layers.ts gives the pins in step with the images', () => {
    const layers = readFileSync(join(repoRoot, 'apps/mobile/src/map/route-layers.ts'), 'utf8');
    expect(/const PIN_TIP_OFFSET = (\d+);/.exec(layers)?.[1]).toBe(String(PIN_TIP_OFFSET));
  });
});

describe('checkMarkers: the committed PNGs are only ever the generator output', () => {
  const copy = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'markers-'));
    cpSync(join(repoRoot, MARKERS_DIR), dir, { recursive: true });
    return dir;
  };

  it('finds nothing wrong with the committed files', () => {
    expect(checkMarkers()).toEqual([]);
  });

  it('reports a missing file, a changed file and a file the generator never writes', () => {
    const dir = copy();
    try {
      rmSync(join(dir, 'mk-start@2x.png'));
      const changed = readFileSync(join(dir, 'mk-pickup.png'));
      changed[changed.length - 20] = (changed[changed.length - 20] ?? 0) ^ 0xff;
      writeFileSync(join(dir, 'mk-pickup.png'), changed);
      writeFileSync(join(dir, 'mk-stray.png'), 'x');
      const problems = checkMarkers(dir);
      expect(problems.join('\n')).toMatch(/mk-start@2x\.png is missing/);
      expect(problems.join('\n')).toMatch(/mk-pickup\.png (differs|is not)/);
      expect(problems.join('\n')).toMatch(/mk-stray\.png is not a marker/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
