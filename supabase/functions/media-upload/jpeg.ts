// What media-upload accepts, and how it cleans it (review-log X1-8, 08 §6.9): a baseline JPEG, grey or colour, at
// most 1024 px a side, decoded and encoded again from the pixels alone, so no EXIF, GPS, comment or other segment
// of the upload survives. jpeg-js is vendored (ADR 0031): no import from the network.
import decode from '../_shared/vendor/jpeg-js/decoder.js';
import encode from '../_shared/vendor/jpeg-js/encoder.js';

export const MAX_SIDE = 1024;
const QUALITY = 80;

export interface Checked {
  width: number;
  height: number;
  /** The file rebuilt from the validated segments only; what the decoder is given. */
  minimal: Uint8Array;
}

const word = (bytes: Uint8Array, at: number) => ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);

/** The Huffman (DHT) or quantisation (DQT) tables of a segment fill its declared length exactly. */
function tablesFit(body: Uint8Array, marker: number): boolean {
  let at = 0;
  while (at < body.length) {
    const first = body[at] ?? 0;
    if (first >> 4 > 1 || (first & 15) > 3) return false;
    if (marker === 0xdb) at += 1 + 64 * ((first >> 4) + 1);
    else {
      let values = 0;
      for (let i = 1; i <= 16; i += 1) values += body[at + i] ?? 0;
      if (values > 256) return false;
      at += 17 + values;
    }
  }
  return at === body.length && at > 0;
}

/** Where the entropy-coded data that starts at `at` ends: the next marker that is not a restart or a stuffed byte. */
function scanEnd(bytes: Uint8Array, at: number): number {
  for (let i = at; i + 1 < bytes.length; i += 1) {
    if (bytes[i] !== 0xff) continue;
    const next = bytes[i + 1] ?? 0;
    if (next === 0 || (next >= 0xd0 && next <= 0xd7)) i += 1;
    else if (next !== 0xff) return i;
  }
  return -1;
}

/**
 * Walks every segment of the file before any decoding (the decoder honours later frames and scans, and reads tables
 * past their declared length): one baseline frame, grey or colour; each component scanned exactly once, in full;
 * tables that fit; APPn and comments skipped; nothing else. Null for anything else.
 */
export function check(bytes: Uint8Array): Checked | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let frame: { width: number; height: number } | null = null;
  const unscanned = new Set<number>();
  let at = 2;
  while (at + 2 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9) {
      if (frame === null || unscanned.size > 0) return null;
      kept.push(new Uint8Array([0xff, 0xd9]));
      const minimal = new Uint8Array(kept.reduce((n, part) => n + part.length, 0));
      kept.reduce((n, part) => (minimal.set(part, n), n + part.length), 0);
      return { ...frame, minimal };
    }
    const length = word(bytes, at + 2);
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    const body = bytes.subarray(at + 4, end);
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      at = end;
      continue;
    }
    if (marker === 0xc0) {
      const components = body[5] ?? 0;
      if (frame !== null || (components !== 1 && components !== 3)) return null; // CMYK has four
      if (body.length !== 6 + 3 * components || body[0] !== 8) return null;
      for (let i = 0; i < components; i += 1) {
        const sampling = body[7 + 3 * i] ?? 0;
        const across = sampling >> 4;
        const down = sampling & 15;
        if (across < 1 || across > 4 || down < 1 || down > 4) return null;
        unscanned.add(body[6 + 3 * i] ?? 0);
      }
      if (unscanned.size !== components) return null;
      frame = { height: word(body, 1), width: word(body, 3) };
      if (frame.width === 0 || frame.height === 0) return null;
    } else if (marker === 0xc4 || marker === 0xdb) {
      if (!tablesFit(body, marker)) return null;
    } else if (marker === 0xdd) {
      if (length !== 4) return null;
    } else if (marker === 0xda) {
      const count = body[0] ?? 0;
      if (frame === null || count < 1 || body.length !== 4 + 2 * count) return null;
      for (let i = 0; i < count; i += 1) {
        if (!unscanned.delete(body[1 + 2 * i] ?? -1)) return null;
      }
      const tail = 1 + 2 * count;
      if (body[tail] !== 0 || body[tail + 1] !== 63 || body[tail + 2] !== 0) return null;
      const next = scanEnd(bytes, end);
      if (next < 0) return null;
      kept.push(bytes.subarray(at, next));
      at = next;
      continue;
    } else {
      return null; // another kind of frame, arithmetic coding, a late line count: not a plain baseline file
    }
    kept.push(bytes.subarray(at, end));
    at = end;
  }
  return null;
}

export type Cleaned = { ok: true; jpeg: Uint8Array } | { ok: false; rule: 'format' | 'size' };

export function clean(bytes: Uint8Array): Cleaned {
  const found = check(bytes);
  if (found === null) return { ok: false, rule: 'format' };
  if (found.width > MAX_SIDE || found.height > MAX_SIDE) return { ok: false, rule: 'size' };
  try {
    const image = decode(found.minimal, {
      useTArray: true,
      tolerantDecoding: false,
      maxResolutionInMP: 1.1,
      maxMemoryUsageInMB: 64,
    });
    if (image.width !== found.width || image.height !== found.height) {
      return { ok: false, rule: 'format' };
    }
    // Only the pixels go to the encoder: it would write back an exifBuffer or comments it was given.
    const out = encode({ data: image.data, width: image.width, height: image.height }, QUALITY);
    return { ok: true, jpeg: new Uint8Array(out.data) };
  } catch {
    return { ok: false, rule: 'format' };
  }
}
