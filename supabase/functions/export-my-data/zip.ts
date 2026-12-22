// The zip writer of export-my-data (08 §20.10: one zip, a JSON file and a readable summary; B43 part 3a). Plain
// zip (PKWARE APPNOTE 4.3): each file deflated with the web platform's CompressionStream, names flagged UTF-8, no
// extra fields, no encryption, no zip64 (a file is at most 20 MB, 01 §11). No library: no new dependency.

export interface ZipFile {
  name: string;
  data: Uint8Array;
}

const TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** The CRC-32 of the zip format (the check value of "123456789" is 0xcbf43926). */
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = (TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** MS-DOS time and date, in UTC (the format has no zone). */
function dosDateTime(at: Date): { time: number; date: number } {
  const year = Math.max(1980, at.getUTCFullYear());
  return {
    time: (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1),
    date: ((year - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate(),
  };
}

const MAX16 = 0xffff;
const MAX32 = 0xffffffff;

/** A name that stays in the archive folder: relative, forward slashes, no `.` or `..` part, no drive or control character. */
function checkName(name: string, bytes: number): void {
  if (
    name === '' ||
    !name.isWellFormed() ||
    bytes > MAX16 ||
    name.startsWith('/') ||
    name.includes('\\') ||
    name.includes(':') ||
    [...name].some((ch) => ch < ' ' || ch === '\u007f') ||
    name.split('/').some((part) => part === '.' || part === '..' || part === '')
  ) {
    throw new Error('zip: name must be a relative path inside the archive');
  }
}

/** One archive of the files, in order, stamped with `at`. */
export async function zip(files: ZipFile[], at: Date): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const { time, date } = dosDateTime(at);
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  const seen = new Set<string>();
  let offset = 0;
  // No zip64: the format's 16- and 32-bit fields would wrap, so refuse rather than write a corrupt archive.
  if (files.length > MAX16) throw new Error('zip: too many files');
  for (const file of files) {
    const name = encoder.encode(file.name);
    checkName(file.name, name.length);
    if (seen.has(file.name)) throw new Error('zip: duplicate name');
    seen.add(file.name);
    const packed = await deflate(file.data);
    if (file.data.length > MAX32 || packed.length > MAX32) throw new Error('zip: file too large');
    const crc = crc32(file.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed: deflate
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 8, true); // deflate
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, packed.length, true);
    lv.setUint32(22, file.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const entry = new Uint8Array(46 + name.length);
    const ev = new DataView(entry.buffer);
    ev.setUint32(0, 0x02014b50, true);
    ev.setUint16(4, 20, true);
    ev.setUint16(6, 20, true);
    ev.setUint16(8, 0x0800, true);
    ev.setUint16(10, 8, true);
    ev.setUint16(12, time, true);
    ev.setUint16(14, date, true);
    ev.setUint32(16, crc, true);
    ev.setUint32(20, packed.length, true);
    ev.setUint32(24, file.data.length, true);
    ev.setUint16(28, name.length, true);
    ev.setUint32(42, offset, true);
    entry.set(name, 46);
    parts.push(local, packed);
    central.push(entry);
    offset += local.length + packed.length;
    if (offset > MAX32) throw new Error('zip: archive too large');
  }
  const size = central.reduce((sum, entry) => sum + entry.length, 0);
  const end = new Uint8Array(22);
  const dv = new DataView(end.buffer);
  dv.setUint32(0, 0x06054b50, true);
  dv.setUint16(8, files.length, true);
  dv.setUint16(10, files.length, true);
  dv.setUint32(12, size, true);
  dv.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at2 = 0;
  for (const part of all) {
    out.set(part, at2);
    at2 += part.length;
  }
  return out;
}
