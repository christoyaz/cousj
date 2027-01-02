// The route map's marker images (design 07 §5.3 "Marker set", §6.4 "Marker images"; B14b part E): the PNGs
// RouteMap registers as style images, at @1x, @2x and @3x, drawn from SVG with resvg (the renderer tools/brand
// uses) so no browser is needed. `mk-stop-1` to `-4` (and `-you-`) are the numbered stop circles. `mk-start` is the driver's navy circle, `mk-pickup` my teal teardrop and
// `mk-campus` the campus's navy one; `mk-campus-block` is the invisible 30 x 40 dp box that drops the base labels
// under a campus pin. The shapes, sizes and shadows are the ones map-lab draws (design/tools/map-lab/page.html:
// a 6 dp margin round each marker for the soft two-layer shadow, a white 2.5 dp ring or stroke, a white MDI
// glyph). The stop digits are Material Design glyphs (`numeric-1` to `-4`), so no font is
// needed (07 §6.4, amended 23 Dec 2026); the cluster pins are not drawn yet. Every colour is a token (07 §3.2.4); the shadow is
// the navy of `elevation` at map-lab's two opacities. The glyph paths are Material Design Icons (`car`,
// `account`, `school`; Apache-2.0, Pictogrammers Free License; @mdi/js 7.4.47), the set the app already ships.
// The committed PNGs are only ever this output: `pnpm test` re-renders them and compares (checkMarkers).
// Usage: node tools/markers/markers.ts           (writes the PNGs)
//        node tools/markers/markers.ts --check   (fails if a committed PNG is missing, extra or differs)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng, render, tokenColour } from '../brand/brand.ts';
import { repoRoot } from '../checks/lib/repo.ts';

export const MARKERS_DIR = 'apps/mobile/assets/map/markers';
const STOP_NUMBERS = [1, 2, 3, 4] as const; // a trip has at most four seats
export const MARKER_IDS = [
  'mk-start',
  'mk-pickup',
  'mk-campus',
  'mk-campus-block',
  ...STOP_NUMBERS.map((i) => `mk-stop-${String(i) as `${typeof i}`}` as const),
  ...STOP_NUMBERS.map((i) => `mk-stop-you-${String(i) as `${typeof i}`}` as const),
  'mk-chip',
  'mk-other',
  'mk-cluster',
  'mk-request',
] as const;
export type MarkerId = (typeof MARKER_IDS)[number];
export const SCALES = [1, 2, 3] as const;

/** The transparent margin round a marker for its shadow, in dp (map-lab's `SH`). */
const MARGIN = 6;
/** The teardrop's own box, 30 x 40 dp (`size.pinWidth`, `size.pinHeight`), its tip 1 dp above the box bottom. */
const TEAR_W = 30;
const TEAR_H = 40;
const TEAR = 'M15 39C13.6 39 2.5 26 2.5 15.5a12.5 12.5 0 0 1 25 0C27.5 26 16.4 39 15 39z';
/** Pixels of the image below a teardrop's tip, in dp: with `icon-anchor: bottom`, the layer lifts the tip onto
 * its point with `icon-offset: [0, PIN_TIP_OFFSET]` (the same number is in apps/mobile/src/map/route-layers.ts,
 * and a test keeps the two equal). The margin below the tip carries the shadow. */
export const PIN_TIP_OFFSET = MARGIN + 1;
const START_DIAMETER = 28; // S0-100
const RING = 2.5;
/** Another driver on Search results: a 20 dp hollow circle with a grey ring and car (07 §5.3). */
const OTHER_DIAMETER = 20;
/** A numbered stop (07 §5.3): 22 dp with a 2.5 dp navy ring, my own 24 dp with a 3 dp teal ring. */
const STOP = { diameter: 22, ring: 2.5, token: 'color.map.pinDriver' };
const MY_STOP = { diameter: 24, ring: 3, token: 'color.map.pinMine' };
/** MDI's digits are 10 of 24 units high; at 21 dp they stand as tall as a bold 12 sp capital. */
const DIGIT_SIZE = 21;
/** The chip the map stretches round a text (07 §6.4): a 24 dp high white pill, wide enough to stretch little. */
const CHIP = { width: 100, height: 24, radius: 10 };

// MDI 7.4.47, 24 x 24 viewBox
const MDI = {
  car: 'M5,11L6.5,6.5H17.5L19,11M17.5,16A1.5,1.5 0 0,1 16,14.5A1.5,1.5 0 0,1 17.5,13A1.5,1.5 0 0,1 19,14.5A1.5,1.5 0 0,1 17.5,16M6.5,16A1.5,1.5 0 0,1 5,14.5A1.5,1.5 0 0,1 6.5,13A1.5,1.5 0 0,1 8,14.5A1.5,1.5 0 0,1 6.5,16M18.92,6C18.72,5.42 18.16,5 17.5,5H6.5C5.84,5 5.28,5.42 5.08,6L3,12V20A1,1 0 0,0 4,21H5A1,1 0 0,0 6,20V19H18V20A1,1 0 0,0 19,21H20A1,1 0 0,0 21,20V12L18.92,6Z',
  account:
    'M12,4A4,4 0 0,1 16,8A4,4 0 0,1 12,12A4,4 0 0,1 8,8A4,4 0 0,1 12,4M12,14C16.42,14 20,15.79 20,18V20H4V18C4,15.79 7.58,14 12,14Z',
  accountClock:
    'M16,14H17.5V16.82L19.94,18.23L19.19,19.53L16,17.69V14M17,12A5,5 0 0,0 12,17A5,5 0 0,0 17,22A5,5 0 0,0 22,17A5,5 0 0,0 17,12M17,10A7,7 0 0,1 24,17A7,7 0 0,1 17,24C14.21,24 11.8,22.36 10.67,20H1V17C1,14.34 6.33,13 9,13C9.6,13 10.34,13.07 11.12,13.2C12.36,11.28 14.53,10 17,10M10,17C10,16.3 10.1,15.62 10.29,15C9.87,14.93 9.43,14.9 9,14.9C6.03,14.9 2.9,16.36 2.9,17V18.1H10.09C10.03,17.74 10,17.37 10,17M9,4A4,4 0 0,1 13,8A4,4 0 0,1 9,12A4,4 0 0,1 5,8A4,4 0 0,1 9,4M9,5.9A2.1,2.1 0 0,0 6.9,8A2.1,2.1 0 0,0 9,10.1A2.1,2.1 0 0,0 11.1,8A2.1,2.1 0 0,0 9,5.9Z',
  school: 'M12,3L1,9L12,15L21,10.09V17H23V9M5,13.18V17.18L12,21L19,17.18V13.18L12,17L5,13.18Z',
} as const;
const DIGITS = {
  1: 'M10,7V9H12V17H14V7H10Z',
  2: 'M9,7V9H13V11H11A2,2 0 0,0 9,13V17H11L15,17V15H11V13H13A2,2 0 0,0 15,11V9A2,2 0 0,0 13,7H9Z',
  3: 'M15,15V13.5A1.5,1.5 0 0,0 13.5,12A1.5,1.5 0 0,0 15,10.5V9C15,7.89 14.1,7 13,7H9V9H13V11H11V13H13V15H9V17H13A2,2 0 0,0 15,15',
  4: 'M9,7V13H13V17H15V7H13V11H11V7H9Z',
} as const;

/** A number in an SVG attribute. */
const n = (value: number): string => String(value);

const WHITE = tokenColour('color.ref.neutral.100');
const SHADOW = tokenColour('color.sys.light.onPrimaryContainer');

/** The two-layer soft shadow of map-lab's `shadowed` (canvas blur b is a Gaussian of b / 2). */
const SHADOW_FILTER = (w: number, h: number): string =>
  `<filter id="shadow" filterUnits="userSpaceOnUse" x="0" y="0" width="${n(w)}" height="${n(h)}" color-interpolation-filters="sRGB">` +
  '<feGaussianBlur in="SourceAlpha" stdDeviation="3" result="b1"/><feOffset in="b1" dy="2" result="o1"/>' +
  `<feFlood flood-color="${SHADOW}" flood-opacity="0.16"/><feComposite in2="o1" operator="in" result="s1"/>` +
  '<feGaussianBlur in="SourceAlpha" stdDeviation="0.75" result="b2"/><feOffset in="b2" dy="0.75" result="o2"/>' +
  `<feFlood flood-color="${SHADOW}" flood-opacity="0.26"/><feComposite in2="o2" operator="in" result="s2"/>` +
  '<feMerge><feMergeNode in="s1"/><feMergeNode in="s2"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';

const glyph = (d: string, cx: number, cy: number, size: number): string =>
  `<path transform="translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${n(size / 24)})" fill="${WHITE}" d="${d}"/>`;

const svg = (w: number, h: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}" height="${n(h)}" viewBox="0 0 ${n(w)} ${n(h)}">${body}</svg>`;

/** The marker's size in dp, margin included. */
export function markerSize(id: MarkerId): { width: number; height: number } {
  if (id === 'mk-start') {
    const side = START_DIAMETER + 2 * MARGIN;
    return { width: side, height: side };
  }
  if (id === 'mk-other') {
    const side = OTHER_DIAMETER + 2 * MARGIN;
    return { width: side, height: side };
  }
  if (id === 'mk-campus-block') return { width: TEAR_W, height: TEAR_H };
  if (id === 'mk-chip') {
    return { width: CHIP.width + 2 * MARGIN, height: CHIP.height + 2 * MARGIN };
  }
  if (id.startsWith('mk-stop-')) {
    const side = (id.startsWith('mk-stop-you-') ? MY_STOP : STOP).diameter + 2 * MARGIN;
    return { width: side, height: side };
  }
  return { width: TEAR_W + 2 * MARGIN, height: TEAR_H + 2 * MARGIN };
}

function teardrop(fill: string, glyphPath: string, glyphSize: number): string {
  const { width, height } = markerSize('mk-pickup');
  const shape = `<path d="${TEAR}" fill="${fill}"/>`;
  return svg(
    width,
    height,
    `<defs>${SHADOW_FILTER(width, height)}</defs>` +
      `<g filter="url(#shadow)"><g transform="translate(${n(MARGIN)} ${n(MARGIN)})">${shape}</g></g>` +
      `<g transform="translate(${n(MARGIN)} ${n(MARGIN)})"><path d="${TEAR}" fill="${fill}" stroke="${WHITE}" ` +
      `stroke-width="${n(RING)}" stroke-linejoin="round"/>${glyph(glyphPath, 15, 15.5, glyphSize)}</g>`,
  );
}

function stopCircle(mine: boolean, digit: keyof typeof DIGITS): string {
  const { diameter, ring, token } = mine ? MY_STOP : STOP;
  const side = diameter + 2 * MARGIN;
  const c = side / 2;
  const colour = tokenColour(token);
  return svg(
    side,
    side,
    `<defs>${SHADOW_FILTER(side, side)}</defs>` +
      `<circle cx="${n(c)}" cy="${n(c)}" r="${n(diameter / 2)}" fill="${tokenColour('color.map.chip')}" filter="url(#shadow)"/>` +
      `<circle cx="${n(c)}" cy="${n(c)}" r="${n((diameter - ring) / 2)}" fill="none" stroke="${colour}" stroke-width="${n(ring)}"/>` +
      glyph(DIGITS[digit], c, c, DIGIT_SIZE).replace(WHITE, colour),
  );
}

/** One marker as an SVG, in dp (the PNGs render it at 1, 2 and 3 pixels to the dp). */
export function markerSvg(id: MarkerId): string {
  const { width, height } = markerSize(id);
  switch (id) {
    case 'mk-start': {
      const c = width / 2;
      return svg(
        width,
        height,
        `<defs>${SHADOW_FILTER(width, height)}</defs>` +
          `<circle cx="${n(c)}" cy="${n(c)}" r="${n(START_DIAMETER / 2)}" fill="${WHITE}" filter="url(#shadow)"/>` +
          `<circle cx="${n(c)}" cy="${n(c)}" r="${n(START_DIAMETER / 2 - RING)}" fill="${tokenColour('color.map.pinDriver')}"/>` +
          glyph(MDI.car, c, c, 16),
      );
    }
    case 'mk-other': {
      const c = width / 2;
      const grey = tokenColour('color.map.routeAlt');
      return svg(
        width,
        height,
        `<defs>${SHADOW_FILTER(width, height)}</defs>` +
          `<circle cx="${n(c)}" cy="${n(c)}" r="${n(OTHER_DIAMETER / 2)}" fill="${WHITE}" filter="url(#shadow)"/>` +
          `<circle cx="${n(c)}" cy="${n(c)}" r="${n((OTHER_DIAMETER - RING) / 2)}" fill="none" stroke="${grey}" stroke-width="${n(RING)}"/>` +
          glyph(MDI.car, c, c, 12).replace(WHITE, grey),
      );
    }
    case 'mk-pickup':
      return teardrop(tokenColour('color.map.pinMine'), MDI.account, 16);
    case 'mk-request':
      // Another member's request pin (07 §6.2; S0-108): the taupe teardrop with a person and a clock.
      return teardrop(tokenColour('color.map.pinOther'), MDI.accountClock, 17);
    case 'mk-campus':
      return teardrop(tokenColour('color.map.pinCampus'), MDI.school, 17);
    case 'mk-cluster':
      // The campus teardrop with no glyph: the map writes the count in its head.
      return teardrop(tokenColour('color.map.pinCampus'), '', 0);
    case 'mk-campus-block':
      return svg(width, height, `<rect width="${n(width)}" height="${n(height)}" fill="none"/>`);
    case 'mk-chip':
      return svg(
        width,
        height,
        `<defs>${SHADOW_FILTER(width, height)}</defs>` +
          `<rect x="${n(MARGIN)}" y="${n(MARGIN)}" width="${n(CHIP.width)}" height="${n(CHIP.height)}" rx="${n(CHIP.radius)}" ` +
          `fill="${tokenColour('color.map.chip')}" filter="url(#shadow)"/>`,
      );
    default:
      return stopCircle(id.startsWith('mk-stop-you-'), Number(id.slice(-1)) as keyof typeof DIGITS);
  }
}

const fileName = (id: MarkerId, scale: (typeof SCALES)[number]): string =>
  `${id}${scale === 1 ? '' : `@${n(scale)}x`}.png`;

/** Every file the generator makes, relative to MARKERS_DIR, rendered now. */
export function markerFiles(): { path: string; png: Buffer }[] {
  return MARKER_IDS.flatMap((id) =>
    SCALES.map((scale) => ({
      path: fileName(id, scale),
      png: render(markerSvg(id), markerSize(id).width * scale),
    })),
  );
}

/** The committed PNGs against a fresh render: same size, every channel within 2 (the renderer's rounding). */
export function checkMarkers(dir: string = join(repoRoot, MARKERS_DIR)): string[] {
  const problems: string[] = [];
  const wanted = markerFiles();
  for (const file of wanted) {
    const path = join(dir, file.path);
    if (!existsSync(path)) {
      problems.push(`${file.path} is missing: run node tools/markers/markers.ts`);
      continue;
    }
    const want = decodePng(file.png);
    const view = new DataView(want.pixels.buffer);
    let got;
    try {
      got = decodePng(readFileSync(path));
    } catch {
      problems.push(`${file.path} is not an 8-bit RGBA PNG: run node tools/markers/markers.ts`);
      continue;
    }
    const extra = got.chunks.filter((type) => !['IHDR', 'IDAT', 'IEND'].includes(type));
    if (extra.length > 0) {
      problems.push(
        `${file.path} carries chunks the generator never writes (${extra.join(', ')}): run node tools/markers/markers.ts`,
      );
      continue;
    }
    const same =
      got.width === want.width &&
      got.height === want.height &&
      got.pixels.every((value, i) => Math.abs(value - view.getUint8(i)) <= 2);
    if (!same)
      problems.push(
        `${file.path} differs from the generator output: run node tools/markers/markers.ts`,
      );
  }
  if (existsSync(dir)) {
    const known = new Set(wanted.map((f) => f.path));
    for (const name of readdirSync(dir)) {
      if (!known.has(name)) problems.push(`${name} is not a marker the generator writes`);
    }
  }
  return problems.sort();
}

/* v8 ignore next -- @preserve */
function main(): void {
  if (process.argv.includes('--check')) {
    const problems = checkMarkers();
    for (const problem of problems) console.error(`markers: ${problem}`);
    process.exitCode = problems.length > 0 ? 1 : 0;
    if (problems.length === 0) console.log('markers: OK (the PNGs are the generator output)');
    return;
  }
  mkdirSync(join(repoRoot, MARKERS_DIR), { recursive: true });
  for (const file of markerFiles()) {
    writeFileSync(join(repoRoot, MARKERS_DIR, file.path), file.png);
    console.log(`markers: wrote ${MARKERS_DIR}/${file.path}`);
  }
}

/* v8 ignore next -- @preserve */
if (import.meta.main) main();
