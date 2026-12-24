// What media-upload accepts, and how it cleans it (review-log X1-8, 08 §6.9): a baseline JPEG, grey or colour, at
// most 1024 px a side, decoded and encoded again from the pixels alone, so no EXIF, GPS, comment or other segment
// of the upload survives. jpeg-js is vendored (ADR 0031): no import from the network.
import decode from '../_shared/vendor/jpeg-js/decoder.js';
import encode from '../_shared/vendor/jpeg-js/encoder.js';

export const MAX_SIDE = 1024;
const QUALITY = 80;

/** The frame header of a baseline JPEG, read before any decoding; null for anything else. */
export function baselineSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    // SOF0 to SOF15 without the tables DHT (C4), JPG (C8) and DAC (CC): only SOF0, baseline, is accepted.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (marker !== 0xc0 || at + 10 > bytes.length) return null;
      const height = ((bytes[at + 5] ?? 0) << 8) | (bytes[at + 6] ?? 0);
      const width = ((bytes[at + 7] ?? 0) << 8) | (bytes[at + 8] ?? 0);
      const components = bytes[at + 9] ?? 0;
      if (components !== 1 && components !== 3) return null; // CMYK has four
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (marker === 0xda || length < 2) return null; // a scan before any frame
    at += 2 + length;
  }
  return null;
}

export type Cleaned = { ok: true; jpeg: Uint8Array } | { ok: false; rule: 'format' | 'size' };

export function clean(bytes: Uint8Array): Cleaned {
  const size = baselineSize(bytes);
  if (size === null) return { ok: false, rule: 'format' };
  if (size.width > MAX_SIDE || size.height > MAX_SIDE) return { ok: false, rule: 'size' };
  try {
    const image = decode(bytes, {
      useTArray: true,
      tolerantDecoding: false,
      maxResolutionInMP: 1.1,
      maxMemoryUsageInMB: 64,
    });
    // Only the pixels go to the encoder: it would write back an exifBuffer or comments it was given.
    const out = encode({ data: image.data, width: image.width, height: image.height }, QUALITY);
    return { ok: true, jpeg: new Uint8Array(out.data) };
  } catch {
    return { ok: false, rule: 'format' };
  }
}
